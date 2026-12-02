using System.Globalization;
using System.Text.Json.Nodes;
using Endgame.Application.Common;
using Endgame.Application.Email;
using Endgame.Domain.Access;
using Endgame.Domain.Credits;
using Endgame.Domain.Platform;
using Endgame.Domain.Runs;
using Endgame.Domain.Tree;
using Endgame.Infrastructure.Access;
using Endgame.Infrastructure.Cascade;
using Endgame.Infrastructure.Credits;
using Endgame.Infrastructure.Persistence;
using Endgame.Infrastructure.Persistence.Records;
using Endgame.Infrastructure.Tenancy;
using Endgame.Infrastructure.Tree;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using static Endgame.Infrastructure.Persistence.Db;

namespace Endgame.Infrastructure.Platform;

public sealed class NotificationOptions
{
    public const string SectionName = "Notifications";

    /// <summary>Whether the background derivation runs. Tests drive it directly instead.</summary>
    public bool Enabled { get; set; } = true;

    public int IntervalSeconds { get; set; } = 30;

    /// <summary>How far back a security review's finding is still news.</summary>
    public int SecurityLookbackDays { get; set; } = 7;
}

public sealed record NotificationSubject(string Kind, Guid Id);

/// <param name="Read">True once the person read it — or once what it asked was answered (<paramref name="Resolved"/>).</param>
/// <param name="Resolved">
/// True when what it asked for is already answered: a verdict decided, an approval given or declined, a hire accepted
/// or declined. Its title then says what happened ("You approved “Accept this plan?”", "Theo was hired as …"), and
/// it no longer counts as unread (D40).
/// </param>
/// <param name="Technical">For an approval: technical mode's detail beside the plain <paramref name="Detail"/> (D71); null otherwise.</param>
/// <param name="ResolvedAt">When what it reported stopped being true, where that is known: an app that stopped working and has since recovered (real-stack review 7, #7).</param>
public sealed record NotificationView(Guid Id, string Kind, string Severity, string Title, string Detail, string Scope, NotificationSubject? Subject, DateTimeOffset CreatedAt, bool Read, DateTimeOffset? EmailedAt, bool Resolved = false,
    string? Technical = null, DateTimeOffset? ResolvedAt = null);

public sealed record NotificationFeed(string Organisation, int Unread, IReadOnlyList<NotificationView> Notifications);

/// <summary>
/// The owner's notification feed (spec: owners are warned; things that need a person). Notifications
/// are raised once per episode (a dedupe key per organisation) and shown to the Admins and Owner whose
/// grant covers the node. Urgent ones are also e-mailed through the outbox, but only when a mail
/// server is configured, so nothing piles up unsent.
/// </summary>
public sealed class NotificationService(
    EndgameDbContext db,
    TenantSession session,
    ScopeResolver scopes,
    AccessService access,
    IEmailSender sender,
    TimeProvider clock,
    Work.RecurringRoleFigures figures)
{
    /// <summary>How an approval's notice is titled: this, then the approval's own title.</summary>
    public const string ApprovalNeededPrefix = "Approval needed: ";

    /// <summary>A verdict research refused over a red line: there is nothing to decide, so its notice says it was refused.</summary>
    public const string RefusedPrefix = "Refused over a red line: ";

    /// <summary>What a refused idea's notice says when research gave no summary.</summary>
    public const string RefusedDetail = "Research found it crosses one of FrostAura's red lines, so it cannot be built here by anyone. Drop it to close it.";

    /// <summary>
    /// A waiting verdict's title, or — for one research refused over a red line — the refusal it is: "Refused over a red line:
    /// {idea}", never "A verdict is waiting" over something nobody may build (console-desktop 7 #8).
    /// </summary>
    public static string VerdictTitle(string ideaText, string? redLine) =>
        redLine is null ? $"A verdict is waiting: {ReadModels.IdeaTitle(ideaText)}" : $"{RefusedPrefix}{ReadModels.IdeaTitle(ideaText)}";

    public const int MaxFeed = 200;

    /// <summary>
    /// What each hire proposal still waiting in an organisation asks, as Home asks it (<see cref="Work.HireText"/>): the place
    /// named where the same role waits in more than one (real-stack review 7, #3), a role-named proposal asked once (#19).
    /// A notice raised before either rule reads as a new one would.
    /// </summary>
    public async Task<Dictionary<Guid, string>> HireQuestionsAsync(Guid organisationId, CancellationToken cancellationToken)
    {
        session.UseOrganisation(organisationId);
        var open = await db.HireProposals.AsNoTracking().Where(h => h.OrganisationId == organisationId && h.Status == Domain.Workforce.HireStatuses.Proposed)
            .OrderBy(h => h.CreatedAt).ToListAsync(cancellationToken);
        var at = new Dictionary<Guid, string?>();
        foreach (var h in open)
        {
            var scope = await scopes.ForRowAsync(h.OrganisationId, h.DivisionId, h.ProjectId, h.AppId, cancellationToken);
            at[h.Id] = scope.Level == NodeLevel.Organisation ? null : scope.Node.Name;
        }

        session.UseOrganisation(organisationId);
        var places = Work.HireText.PlacesToName(open.Select(h => (h.Id, h.Role, at[h.Id])).ToList());
        return open.ToDictionary(h => h.Id, h => Work.HireText.Question(h.Name, h.Role, places.GetValueOrDefault(h.Id)));
    }

    /// <summary>
    /// The reason each hire proposal still waiting is shown with, as Home and the Hiring panel show it
    /// (<see cref="Work.RecurringRoleFigures.ReasonAsync"/>): a promotion's figures read as they stand now.
    /// </summary>
    public async Task<Dictionary<Guid, string>> HireReasonsAsync(Guid organisationId, CancellationToken cancellationToken)
    {
        session.UseOrganisation(organisationId);
        var open = await db.HireProposals.AsNoTracking().Where(h => h.OrganisationId == organisationId && h.Status == Domain.Workforce.HireStatuses.Proposed)
            .ToListAsync(cancellationToken);
        var reasons = new Dictionary<Guid, string>();
        foreach (var h in open)
        {
            reasons[h.Id] = await figures.ReasonAsync(h, cancellationToken);
        }

        session.UseOrganisation(organisationId);
        return reasons;
    }

    /// <summary>Raises one notification unless its key was raised before. True when it is new.</summary>
    public async Task<bool> RaiseAsync(ResolvedScope at, string kind, string title, string detail, NotificationSubject? subject, string dedupeKey, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(at);
        session.UseOrganisation(at.OrganisationId);
        var severity = NotificationKinds.SeverityOf(kind);
        var id = Guid.NewGuid();
        var subjectJson = subject is null ? "{}" : new JsonObject { ["kind"] = subject.Kind, ["id"] = subject.Id.ToString() }.ToJsonString();
        await using var command = await db.CommandAsync("""
            INSERT INTO notifications (id, organisation_id, division_id, project_id, app_id, kind, severity, title, detail, subject, dedupe_key, created_at)
            VALUES (@id, @org, @division, @project, @app, @kind, @severity, @title, @detail, @subject, @key, @now)
            ON CONFLICT (organisation_id, dedupe_key) DO NOTHING
            """, cancellationToken,
            P("id", id), P("org", at.OrganisationId), P("division", at.DivisionId), P("project", at.ProjectId), P("app", at.AppId), P("kind", kind),
            P("severity", severity), P("title", Clip(title, 300)), P("detail", Clip(detail, 2000)), Json("subject", subjectJson), P("key", Clip(dedupeKey, 200)), P("now", clock.GetUtcNow()));
        var inserted = await command.ExecuteNonQueryAsync(cancellationToken) == 1;
        if (inserted && severity == NotificationKinds.Urgent && sender.IsConfigured)
        {
            await EmailAsync(at, id, title, detail, cancellationToken);
        }

        return inserted;
    }

    /// <summary>
    /// An app that stopped working reports itself running again: each of its crash notices still open records when it
    /// recovered (in the notice's subject), so the feed says "recovered" and the notice no longer needs anyone (real-stack
    /// review 7, #7). Returns how many notices it settled.
    /// </summary>
    public async Task<int> AppRecoveredAsync(ResolvedScope app, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(app);
        session.UseOrganisation(app.OrganisationId);
        await using var command = await db.CommandAsync("""
            UPDATE notifications SET subject = subject || jsonb_build_object('recoveredAt', @now::timestamptz)
            WHERE organisation_id = @org AND kind = @kind AND subject ->> 'kind' = 'app' AND subject ->> 'id' = @app
              AND subject -> 'recoveredAt' IS NULL
            """, cancellationToken, P("org", app.OrganisationId), P("kind", NotificationKinds.AppCrashed), P("app", app.AppId!.Value.ToString()), P("now", clock.GetUtcNow()));
        return await command.ExecuteNonQueryAsync(cancellationToken);
    }

    /// <summary>
    /// An Owner asked FrostAura for credits: every operator is told, in each organisation where they hold
    /// a role at the top — their own feed — and only operators see it there (<see cref="FeedAsync"/>).
    /// </summary>
    public async Task<int> RaiseTopUpRequestedAsync(Guid requestId, string organisationName, decimal credits, string note, CancellationToken cancellationToken)
    {
        session.UseSystem();
        var operatorIds = await access.OperatorIdsAsync(cancellationToken);
        var homes = await db.Memberships.AsNoTracking().Where(m => operatorIds.Contains(m.UserId) && m.DivisionId == null).Select(m => m.OrganisationId).Distinct().ToListAsync(cancellationToken);
        var raised = 0;
        foreach (var home in homes)
        {
            var root = await scopes.ForRowAsync(home, null, null, null, cancellationToken);
            var amount = CreditText.Format(credits);
            raised += await RaiseAsync(root, NotificationKinds.TopUpRequested, $"{organisationName} asks for {amount} credits",
                note.Length > 0 ? note : "No note was given. Answer it under Every organisation.", new NotificationSubject("topup_request", requestId), $"topup.requested:{requestId:N}", cancellationToken) ? 1 : 0;
        }

        session.Clear();
        return raised;
    }

    /// <summary>The feed for one person in one organisation, newest first: what their grants make theirs to act on.</summary>
    public async Task<NotificationFeed> FeedAsync(Guid userId, string? organisation, bool unreadOnly, int limit, CancellationToken cancellationToken)
    {
        var org = await OrganisationAsync(userId, organisation, cancellationToken);
        var grants = await access.GrantsInOrganisationAsync(userId, org.OrganisationId, cancellationToken);
        var covering = grants.Where(g => g.Role >= MemberRole.Admin).ToList();
        if (covering.Count == 0 && !await access.IsOperatorAsync(userId, cancellationToken))
        {
            return new NotificationFeed(org.Path.ToString(), 0, []);
        }

        session.UseOrganisation(org.OrganisationId);
        var everything = covering.Any(g => g.Level == NodeLevel.Organisation) || covering.Count == 0;
        var nodes = covering.Select(g => g.NodeId).ToHashSet();
        // Another organisation's top-up request is for FrostAura's operators only, never their colleagues.
        var operatorOnly = !await access.IsOperatorAsync(userId, cancellationToken);
        session.UseOrganisation(org.OrganisationId);
        var rows = await db.Notifications.AsNoTracking().Where(n => n.OrganisationId == org.OrganisationId && (!operatorOnly || n.Kind != NotificationKinds.TopUpRequested))
            .OrderByDescending(n => n.CreatedAt).Take(1000).ToListAsync(cancellationToken);
        var visible = rows.Where(n => everything || new[] { n.DivisionId, n.ProjectId, n.AppId }.Any(id => id is { } x && nodes.Contains(x))).ToList();
        var ids = visible.Select(n => n.Id).ToList();
        var read = (await db.NotificationReads.AsNoTracking().Where(r => r.OrganisationId == org.OrganisationId && r.UserId == userId && ids.Contains(r.NotificationId))
            .Select(r => r.NotificationId).ToListAsync(cancellationToken)).ToHashSet();
        var answered = await AnsweredAsync(org.OrganisationId, userId, visible, cancellationToken);
        var recovered = await RecoveredAsync(org.OrganisationId, visible, answered, cancellationToken);
        var hireQuestions = visible.Any(n => n.Kind == NotificationKinds.Hire) ? await HireQuestionsAsync(org.OrganisationId, cancellationToken) : [];
        var hireReasons = visible.Any(n => n.Kind == NotificationKinds.Hire) ? await HireReasonsAsync(org.OrganisationId, cancellationToken) : [];
        bool Unread(NotificationRecord n) => !read.Contains(n.Id) && !answered.ContainsKey(n.Id);
        var paths = new Dictionary<(Guid?, Guid?, Guid?), string>();
        var views = new List<NotificationView>();
        var shown = visible.Where(n => !unreadOnly || Unread(n)).Take(Math.Clamp(limit, 1, MaxFeed)).ToList();
        var technical = await Runs.ApprovalService.TechnicalAsync(db, org.OrganisationId,
            shown.Where(n => n.Kind == NotificationKinds.Approval && n.DedupeKey.StartsWith("approval:", StringComparison.Ordinal))
                .Select(n => Guid.TryParseExact(n.DedupeKey["approval:".Length..], "N", out var a) ? a : Guid.Empty).Where(a => a != Guid.Empty).ToList(), cancellationToken);
        foreach (var n in shown)
        {
            if (!paths.TryGetValue((n.DivisionId, n.ProjectId, n.AppId), out var path))
            {
                path = (await scopes.ForRowAsync(n.OrganisationId, n.DivisionId, n.ProjectId, n.AppId, cancellationToken)).Path.ToString();
                paths[(n.DivisionId, n.ProjectId, n.AppId)] = path;
            }

            var subject = JsonNode.Parse(n.SubjectJson);
            var resolved = answered.TryGetValue(n.Id, out var outcome);
            var recoveredAt = recovered.TryGetValue(n.Id, out var back) ? back : null;
            var (noticeTitle, noticeDetail, noticeTechnical) = (n.Title, n.Detail, (string?)null);
            if (n.Kind == NotificationKinds.Hire && n.DedupeKey.StartsWith("hire:", StringComparison.Ordinal)
                && Guid.TryParseExact(n.DedupeKey["hire:".Length..], "N", out var hireId) && hireQuestions.TryGetValue(hireId, out var question))
            {
                // A proposal still waiting asks what Home asks, whenever its notice was raised (real-stack review 7, #3 and #19),
                // and gives the reason Home and Hiring give: a promotion's figures as they stand now, from the one source
                // (real-stack review 8, #3 — "briefed 12 times" on Home, "8 … briefed" in the notice raised days before).
                noticeTitle = question;
                noticeDetail = hireReasons.GetValueOrDefault(hireId) ?? noticeDetail;
            }

            if (n.Kind == NotificationKinds.Approval && n.Title.StartsWith(ApprovalNeededPrefix, StringComparison.Ordinal))
            {
                // A notice raised before the plain-detail fix reads as a new one would (R2-5).
                var (plainTitle, plainDetail, raw) = Runs.OlderApprovals.Plain(n.Title[ApprovalNeededPrefix.Length..], n.Detail, null, null);
                (noticeTitle, noticeDetail, noticeTechnical) = (ApprovalNeededPrefix + plainTitle, plainDetail, raw);
            }

            views.Add(new NotificationView(n.Id, n.Kind, n.Severity, resolved ? outcome! : noticeTitle, noticeDetail, path,
                subject?["kind"] is JsonValue k && Guid.TryParse(subject["id"]?.GetValue<string>(), out var sid) ? new NotificationSubject(k.GetValue<string>(), sid) : null,
                n.CreatedAt, read.Contains(n.Id) || resolved, n.EmailedAt, resolved,
                n.Kind == NotificationKinds.Approval && Guid.TryParseExact(n.DedupeKey.StartsWith("approval:", StringComparison.Ordinal) ? n.DedupeKey["approval:".Length..] : "", "N", out var aid)
                    ? technical.GetValueOrDefault(aid) ?? noticeTechnical : null,
                recoveredAt));
        }

        session.UseOrganisation(org.OrganisationId);
        return new NotificationFeed(org.Path.ToString(), visible.Count(Unread), views);
    }

    /// <summary>
    /// The notifications among <paramref name="rows"/> whose question is already answered, each with a title that says
    /// what happened. Read from the subject as it is now, so a notice can never ask what was settled.
    /// </summary>
    private async Task<Dictionary<Guid, string>> AnsweredAsync(Guid organisationId, Guid viewer, IReadOnlyList<NotificationRecord> rows, CancellationToken cancellationToken)
    {
        static Guid? Keyed(NotificationRecord n, string prefix) =>
            n.DedupeKey.StartsWith(prefix, StringComparison.Ordinal) && Guid.TryParseExact(n.DedupeKey[prefix.Length..], "N", out var id) ? id : null;
        var approvalIds = rows.Where(n => n.Kind == NotificationKinds.Approval).Select(n => Keyed(n, "approval:")).OfType<Guid>().ToList();
        var hireIds = rows.Where(n => n.Kind == NotificationKinds.Hire).Select(n => Keyed(n, "hire:")).OfType<Guid>().ToList();
        var ideaIds = rows.Where(n => n.Kind == NotificationKinds.Verdict).Select(n => Keyed(n, "verdict:")).OfType<Guid>().ToList();
        var result = new Dictionary<Guid, string>();
        if (approvalIds.Count + hireIds.Count + ideaIds.Count == 0)
        {
            return result;
        }

        session.UseOrganisation(organisationId);
        var approvals = (await db.Approvals.AsNoTracking().Where(a => a.OrganisationId == organisationId && approvalIds.Contains(a.Id) && a.Status != ApprovalStatuses.Pending)
            .Select(a => new { a.Id, a.Title, a.Detail, a.Status, a.AnsweredBy }).ToListAsync(cancellationToken))
            // An answer to an approval from before the plain-detail fix names it as a new one would (R2-5).
            .Select(a => new { a.Id, Title = Runs.OlderApprovals.Plain(a.Title, a.Detail, null, null).Title, a.Status, a.AnsweredBy })
            .ToDictionary(a => a.Id);
        var hires = await db.HireProposals.AsNoTracking().Where(h => h.OrganisationId == organisationId && hireIds.Contains(h.Id) && h.Status != Domain.Workforce.HireStatuses.Proposed)
            .Select(h => new { h.Id, h.Name, h.Role, h.Status, h.DecidedVia, h.DecidedBy }).ToDictionaryAsync(h => h.Id, cancellationToken);
        var ideas = await db.Ideas.AsNoTracking().Where(i => i.OrganisationId == organisationId && ideaIds.Contains(i.Id) && i.Status != IdeaStatuses.AwaitingDecision)
            .Select(i => new { i.Id, i.Text, i.Status, i.DecidedBy, i.DecidedVia }).ToDictionaryAsync(i => i.Id, cancellationToken);
        var people = approvals.Values.Select(a => a.AnsweredBy).Concat(ideas.Values.Select(i => i.DecidedBy)).OfType<Guid>().Distinct().ToList();
        var names = await db.Users.AsNoTracking().Where(u => people.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.DisplayName, cancellationToken);
        string Who(Guid? by) => by == viewer ? "You" : by is { } id && names.TryGetValue(id, out var name) && name.Length > 0 ? name : "Someone";
        string Decider(Guid? by, string? via) => by is null && via == IdeaDecisions.ByAutoMode ? "Auto-mode" : Who(by);

        foreach (var n in rows)
        {
            var outcome = n.Kind switch
            {
                NotificationKinds.Approval when Keyed(n, "approval:") is { } id && approvals.TryGetValue(id, out var a) => a.Status switch
                {
                    ApprovalStatuses.Approved => $"{Who(a.AnsweredBy)} approved “{a.Title}”",
                    ApprovalStatuses.Rejected => $"{Who(a.AnsweredBy)} declined “{a.Title}”",
                    ApprovalStatuses.Expired => $"No longer waiting: “{a.Title}” — the work ended before it was answered",
                    _ => $"No longer waiting: “{a.Title}”",
                },
                NotificationKinds.Hire when Keyed(n, "hire:") is { } id && hires.TryGetValue(id, out var h) =>
                    Work.HireText.Outcome(h.Name, h.Role, h.Status == Domain.Workforce.HireStatuses.Accepted, Work.HireService.IsWithdrawn(h.Status, h.DecidedVia, h.DecidedBy)),
                // A verdict auto-mode acted on has no person as its decider: it says so, never "Someone chose to build".
                NotificationKinds.Verdict when Keyed(n, "verdict:") is { } id && ideas.TryGetValue(id, out var i) => i.Status switch
                {
                    IdeaStatuses.Building => $"{Decider(i.DecidedBy, i.DecidedVia)} chose to build: {ReadModels.IdeaTitle(i.Text)}",
                    IdeaStatuses.Dropped => $"{Decider(i.DecidedBy, i.DecidedVia)} dropped: {ReadModels.IdeaTitle(i.Text)}",
                    _ => $"Being researched again: {ReadModels.IdeaTitle(i.Text)}",
                },
                _ => null,
            };
            if (outcome is not null)
            {
                result[n.Id] = Clip(outcome, 300);
            }
        }

        return result;
    }

    /// <summary>
    /// The crash notices among <paramref name="rows"/> whose app has recovered (real-stack review 7, #7): each is added to
    /// <paramref name="answered"/> with a title that says so, and returned with when it recovered — recorded on the notice
    /// when the app reported itself running again, or unknown (null) for a notice from before that was recorded, whose app
    /// is running now. An app that is down again leaves its newest notice open.
    /// </summary>
    private async Task<Dictionary<Guid, DateTimeOffset?>> RecoveredAsync(Guid organisationId, IReadOnlyList<NotificationRecord> rows, Dictionary<Guid, string> answered, CancellationToken cancellationToken)
    {
        var result = new Dictionary<Guid, DateTimeOffset?>();
        var crashes = rows.Where(n => n.Kind == NotificationKinds.AppCrashed)
            .Select(n => (Row: n, Subject: JsonNode.Parse(n.SubjectJson) as JsonObject))
            .Where(x => x.Subject?["kind"]?.GetValue<string>() == "app" && Guid.TryParse(x.Subject["id"]?.GetValue<string>(), out _))
            .ToList();
        if (crashes.Count == 0)
        {
            return result;
        }

        var appIds = crashes.Select(x => Guid.Parse(x.Subject!["id"]!.GetValue<string>())).Distinct().ToList();
        session.UseOrganisation(organisationId);
        var apps = await db.Apps.AsNoTracking().Where(a => a.OrganisationId == organisationId && appIds.Contains(a.Id)).Select(a => new { a.Id, a.Name, a.Status }).ToDictionaryAsync(a => a.Id, cancellationToken);
        foreach (var (row, subject) in crashes)
        {
            var id = Guid.Parse(subject!["id"]!.GetValue<string>());
            DateTimeOffset? at = subject["recoveredAt"] is JsonValue v && v.TryGetValue<DateTimeOffset>(out var when) ? when : null;
            var upNow = apps.TryGetValue(id, out var app) && app.Status is NodeStatuses.Running or NodeStatuses.Sleeping;
            if (at is null && !upNow)
            {
                continue;
            }

            result[row.Id] = at;
            answered[row.Id] = Clip($"{app?.Name ?? "The app"} stopped working, and has recovered", 300);
        }

        return result;
    }

    public async Task MarkReadAsync(Guid userId, Guid notificationId, CancellationToken cancellationToken)
    {
        var org = await scopes.OrganisationOfAsync(db.Notifications, q => q.Where(n => n.Id == notificationId).Select(n => n.OrganisationId), cancellationToken)
            ?? throw EndgameProblem.NotFound("The notification");
        var feed = await FeedAsync(userId, (await scopes.ForRowAsync(org, null, null, null, cancellationToken)).Path.ToString(), false, MaxFeed, cancellationToken);
        if (feed.Notifications.All(n => n.Id != notificationId))
        {
            throw EndgameProblem.NotFound("The notification");
        }

        await InsertReadsAsync(org, userId, [notificationId], cancellationToken);
    }

    public async Task<int> MarkAllReadAsync(Guid userId, string? organisation, CancellationToken cancellationToken)
    {
        var feed = await FeedAsync(userId, organisation, true, MaxFeed, cancellationToken);
        if (feed.Notifications.Count == 0)
        {
            return 0;
        }

        var org = await scopes.RequireAsync(feed.Organisation, cancellationToken);
        await InsertReadsAsync(org.OrganisationId, userId, feed.Notifications.Select(n => n.Id).ToList(), cancellationToken);
        return feed.Notifications.Count;
    }

    private async Task InsertReadsAsync(Guid organisationId, Guid userId, IReadOnlyList<Guid> ids, CancellationToken cancellationToken)
    {
        session.UseOrganisation(organisationId);
        await using var command = await db.CommandAsync("""
            INSERT INTO notification_reads (organisation_id, notification_id, user_id, read_at)
            SELECT @org, id, @user, @now FROM unnest(@ids) AS id
            ON CONFLICT DO NOTHING
            """, cancellationToken, P("org", organisationId), P("user", userId), P("now", clock.GetUtcNow()),
            new Npgsql.NpgsqlParameter("ids", NpgsqlTypes.NpgsqlDbType.Array | NpgsqlTypes.NpgsqlDbType.Uuid) { Value = ids.ToArray() });
        await command.ExecuteNonQueryAsync(cancellationToken);
    }

    private async Task<ResolvedScope> OrganisationAsync(Guid userId, string? organisation, CancellationToken cancellationToken)
    {
        var slug = organisation ?? (await access.MembershipsOfAsync(userId, cancellationToken)).FirstOrDefault()?.OrganisationSlug
            ?? throw new EndgameProblem(409, "no_organisation", "No organisation yet", "Notifications belong to an organisation.");
        var scope = await scopes.RequireAsync(slug, cancellationToken);
        if (scope.Level != NodeLevel.Organisation)
        {
            throw EndgameProblem.Invalid("Pass the organisation's slug.");
        }

        // A role anywhere in the organisation is enough to have a feed; someone with none (and no
        // operator's entry, which is logged) is told it does not exist.
        if ((await access.GrantsInOrganisationAsync(userId, scope.OrganisationId, cancellationToken)).Count == 0)
        {
            await access.RequireAsync(userId, scope, MemberRole.Viewer, cancellationToken);
        }

        return scope;
    }

    /// <summary>An urgent notification, queued to the organisation's Owner and Admins (at the organisation) through the outbox.</summary>
    private async Task EmailAsync(ResolvedScope at, Guid notificationId, string title, string detail, CancellationToken cancellationToken)
    {
        var recipients = await (from m in db.Memberships.AsNoTracking()
                                join u in db.Users.AsNoTracking() on m.UserId equals u.Id
                                where m.OrganisationId == at.OrganisationId && m.DivisionId == null && (m.Role == "owner" || m.Role == "admin") && u.Email != null
                                select u.Email!).Distinct().ToListAsync(cancellationToken);
        if (recipients.Count == 0)
        {
            return;
        }

        var now = clock.GetUtcNow();
        db.EmailMessages.Add(new EmailMessageRecord
        {
            Id = Guid.NewGuid(),
            OrganisationId = at.OrganisationId,
            AppId = null,
            Recipients = recipients.ToArray(),
            Subject = Clip($"{at.Nodes[0].Name}: {title}", 300),
            TextBody = $"{title}\n\n{detail}\n\n({string.Join(" › ", at.Nodes.Select(n => n.Name))})",
            Status = "queued",
            NextAttemptAt = now,
            CreatedAt = now,
        });
        await db.SaveChangesAsync(cancellationToken);
        db.ChangeTracker.Clear();
        await db.Notifications.Where(n => n.OrganisationId == at.OrganisationId && n.Id == notificationId)
            .ExecuteUpdateAsync(u => u.SetProperty(n => n.EmailedAt, now), cancellationToken);
    }

    private static string Clip(string text, int max) => text.Length > max ? text[..max] : text;
}

/// <summary>
/// Derives the feed from what is true, every <see cref="NotificationOptions.IntervalSeconds"/>: a
/// verdict or approval or hire proposal waiting, a budget at 80 % and at its cap, the balance at zero,
/// halfway to the overdraft limit and at it, an app that crashed, a security review's finding. Each
/// episode has its own key, so it is raised once; a top-up starts a new episode for the balance.
/// </summary>
public sealed class NotificationSweep(IServiceScopeFactory scopeFactory, IOptions<NotificationOptions> options, TimeProvider clock, ILogger<NotificationSweep> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!options.Value.Enabled)
        {
            return;
        }

        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(Math.Max(5, options.Value.IntervalSeconds)));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await RunOnceAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning(ex, "The notification sweep failed; it runs again shortly.");
            }
        }
    }

    /// <summary>One pass over every organisation. Returns how many notifications were new.</summary>
    public async Task<int> RunOnceAsync(CancellationToken cancellationToken)
    {
        await using var outer = scopeFactory.CreateAsyncScope();
        var db = outer.ServiceProvider.GetRequiredService<EndgameDbContext>();
        outer.ServiceProvider.GetRequiredService<TenantSession>().UseSystem();
        var organisations = await db.Organisations.AsNoTracking().Select(o => o.Id).ToListAsync(cancellationToken);
        var raised = 0;
        foreach (var org in organisations)
        {
            await using var scope = scopeFactory.CreateAsyncScope();
            raised += await OrganisationAsync(scope.ServiceProvider, org, cancellationToken);
        }

        return raised;
    }

    private async Task<int> OrganisationAsync(IServiceProvider services, Guid organisationId, CancellationToken cancellationToken)
    {
        var db = services.GetRequiredService<EndgameDbContext>();
        var session = services.GetRequiredService<TenantSession>();
        var scopes = services.GetRequiredService<ScopeResolver>();
        var notifications = services.GetRequiredService<NotificationService>();
        var ledger = services.GetRequiredService<CreditLedger>();
        var now = clock.GetUtcNow();
        var raised = 0;
        var root = await scopes.ForRowAsync(organisationId, null, null, null, cancellationToken);
        session.UseOrganisation(organisationId);

        async Task Raise(Guid? division, Guid? project, Guid? app, string kind, string title, string detail, NotificationSubject? subject, string key)
        {
            var at = division is null ? root : await scopes.ForRowAsync(organisationId, division, project, app, cancellationToken);
            raised += await notifications.RaiseAsync(at, kind, title, detail, subject, key, cancellationToken) ? 1 : 0;
            session.UseOrganisation(organisationId);
        }

        foreach (var idea in await db.Ideas.AsNoTracking().Where(i => i.OrganisationId == organisationId && i.Status == IdeaStatuses.AwaitingDecision).ToListAsync(cancellationToken))
        {
            await Raise(idea.DivisionId, idea.ProjectId, idea.AppId, NotificationKinds.Verdict, NotificationService.VerdictTitle(idea.Text, idea.RedLine),
                idea.VerdictSummary ?? (idea.RedLine is null ? "Research has finished; build, change, overrule or drop it." : NotificationService.RefusedDetail), new NotificationSubject("idea", idea.Id), $"verdict:{idea.Id:N}");
        }

        var approvals = await (from a in db.Approvals.AsNoTracking()
                               join r in db.Runs.AsNoTracking() on new { a.OrganisationId, Id = a.RunId } equals new { r.OrganisationId, r.Id }
                               where a.OrganisationId == organisationId && a.Status == ApprovalStatuses.Pending
                               select new { a.Id, a.Title, a.Detail, a.RunId, r.DivisionId, r.ProjectId, r.AppId }).ToListAsync(cancellationToken);
        foreach (var a in approvals)
        {
            await Raise(a.DivisionId, a.ProjectId, a.AppId, NotificationKinds.Approval, $"{NotificationService.ApprovalNeededPrefix}{a.Title}", a.Detail.Length == 0 ? "Work is waiting for your sign-off." : a.Detail,
                new NotificationSubject("run", a.RunId), $"approval:{a.Id:N}");
        }

        var questions = await notifications.HireQuestionsAsync(organisationId, cancellationToken);
        foreach (var h in await db.HireProposals.AsNoTracking().Where(h => h.OrganisationId == organisationId && h.Status == Domain.Workforce.HireStatuses.Proposed).ToListAsync(cancellationToken))
        {
            await Raise(h.DivisionId, h.ProjectId, h.AppId, NotificationKinds.Hire, questions.GetValueOrDefault(h.Id) ?? Work.HireText.Question(h.Name, h.Role), h.Reason, new NotificationSubject("hire", h.Id), $"hire:{h.Id:N}");
        }

        // Budgets: every monthly cap on a node, against this month's spend at it.
        var month = now.UtcDateTime.ToString("yyyy-MM", CultureInfo.InvariantCulture);
        // The month named, never "this month": a notice read in the next month still says which (real-stack review 6, #44).
        var monthName = MonthName(now);
        var spend = await ledger.SpendThisMonthByNodeAsync(organisationId, cancellationToken);
        session.UseOrganisation(organisationId);
        var caps = await db.CascadeEntries.AsNoTracking().Where(e => e.OrganisationId == organisationId && e.Kind == "budget" && e.Key == Domain.Cascade.CascadeKeys.MonthlyCredits).ToListAsync(cancellationToken);
        foreach (var cap in caps)
        {
            if (CascadeService.NumberOf(JsonNode.Parse(cap.ValueJson)) is not { } limit || limit <= 0)
            {
                continue;
            }

            var spent = spend.Where(s => (cap.DivisionId == null || s.DivisionId == cap.DivisionId) && (cap.ProjectId == null || s.ProjectId == cap.ProjectId) && (cap.AppId == null || s.AppId == cap.AppId)).Sum(s => s.Credits);
            var node = cap.NodeId();
            var at = await scopes.ForRowAsync(organisationId, cap.DivisionId, cap.ProjectId, cap.AppId, cancellationToken);
            session.UseOrganisation(organisationId);
            // The title names the level; the figures need no path (people read both, in the console and by e-mail).
            var figures = $"{Credits(spent)} of {Credits(limit)} credits spent in {monthName}.";
            if (spent >= limit)
            {
                await Raise(cap.DivisionId, cap.ProjectId, cap.AppId, NotificationKinds.BudgetCap, $"{at.Node.Name} reached its monthly budget",
                    figures + " Work there stops until the budget is raised or the month turns.", null, $"budget.cap:{node:N}:{month}");
            }
            else if (spent >= limit * 0.8m)
            {
                await Raise(cap.DivisionId, cap.ProjectId, cap.AppId, NotificationKinds.Budget80, $"{at.Node.Name} has used 80% of its monthly budget", figures, null, $"budget.80:{node:N}:{month}");
            }
        }

        foreach (var e in await db.Employees.AsNoTracking().Where(e => e.OrganisationId == organisationId && e.MonthlyCreditLimit != null && e.MonthlyCreditLimit > 0 && e.Status != EmployeeStatuses.Released).ToListAsync(cancellationToken))
        {
            var spent = spend.Where(s => s.EmployeeId == e.Id).Sum(s => s.Credits);
            var limit = e.MonthlyCreditLimit!.Value;
            var figures = $"{Credits(spent)} of {Credits(limit)} credits spent in {monthName}.";
            if (spent >= limit)
            {
                await Raise(e.DivisionId, e.ProjectId, e.AppId, NotificationKinds.BudgetCap, $"{e.Name} reached their monthly budget", figures + " They stop until it is raised or the month turns.",
                    new NotificationSubject("employee", e.Id), $"budget.cap:{e.Id:N}:{month}");
            }
            else if (spent >= limit * 0.8m)
            {
                await Raise(e.DivisionId, e.ProjectId, e.AppId, NotificationKinds.Budget80, $"{e.Name} has used 80% of their monthly budget", figures,
                    new NotificationSubject("employee", e.Id), $"budget.80:{e.Id:N}:{month}");
            }
        }

        // The balance: at zero, halfway to the overdraft limit, at it. A top-up starts a new episode.
        var position = await ledger.PositionAsync(root, now, cancellationToken);
        session.UseOrganisation(organisationId);
        var lastTopUp = await db.CreditEntries.AsNoTracking().Where(c => c.OrganisationId == organisationId && c.Kind == "top_up")
            .OrderByDescending(c => c.CreatedAt).Select(c => (Guid?)c.Id).FirstOrDefaultAsync(cancellationToken);
        var episode = lastTopUp?.ToString("N") ?? "start";
        var limitDepth = position.OverdraftLimit;
        if (position.Balance <= 0 && (lastTopUp is not null || position.Balance < 0))
        {
            await Raise(null, null, null, NotificationKinds.CreditsZero, "Credits have run out",
                $"The balance is {Credits(position.Balance)} credits. Work goes on into the overdraft of up to {Credits(limitDepth)} credits; ask FrostAura for a top-up.",
                null, $"credits.zero:{episode}");
        }

        if (limitDepth > 0 && position.Balance <= -limitDepth / 2m && position.Balance > -limitDepth)
        {
            await Raise(null, null, null, NotificationKinds.OverdraftHalf, "Halfway to the overdraft limit",
                $"The balance is {Credits(position.Balance)} credits, of an overdraft limit of {Credits(limitDepth)}. At the limit, work stops and apps pause until a top-up.",
                null, $"overdraft.half:{episode}");
        }

        if ((lastTopUp is not null || position.Balance < 0) && position.Balance <= -limitDepth)
        {
            await Raise(null, null, null, NotificationKinds.OverdraftLimit, "The overdraft limit is reached: work has stopped and apps are paused",
                $"The balance is {Credits(position.Balance)} credits. Nothing is deleted; a top-up restores everything at once.", null, $"overdraft.limit:{episode}");
        }

        // Security reviews that found problems.
        var since = now.AddDays(-Math.Max(1, options.Value.SecurityLookbackDays));
        await using (var command = await db.CommandAsync("""
            SELECT e.run_id, e.seq, r.division_id, r.project_id, r.app_id, r.title, jsonb_array_length(COALESCE(e.payload -> 'findings', '[]'::jsonb))
            FROM run_events e JOIN runs r ON r.organisation_id = e.organisation_id AND r.id = e.run_id
            WHERE e.organisation_id = @org AND e.type = 'message' AND e.at >= @since
              AND e.payload ->> 'kind' = 'security.review' AND e.payload ->> 'passed' = 'false'
              AND jsonb_typeof(COALESCE(e.payload -> 'findings', '[]'::jsonb)) = 'array'
            """, cancellationToken, P("org", organisationId), P("since", since)))
        {
            var findings = new List<(Guid Run, long Seq, Guid? D, Guid? P, Guid? A, string Title, int Count)>();
            await using (var reader = await command.ExecuteReaderAsync(cancellationToken))
            {
                while (await reader.ReadAsync(cancellationToken))
                {
                    findings.Add((reader.GetGuid(0), reader.GetInt64(1), reader.GuidOrNull("division_id"), reader.GuidOrNull("project_id"), reader.GuidOrNull("app_id"), reader.GetString(5), reader.GetInt32(6)));
                }
            }

            foreach (var f in findings)
            {
                await Raise(f.D, f.P, f.A, NotificationKinds.SecurityFinding, $"The security review found {f.Count} problem{(f.Count == 1 ? "" : "s")}",
                    $"In \"{f.Title}\". Publishing waits until they are fixed.", new NotificationSubject("run", f.Run), $"security:{f.Run:N}:{f.Seq}");
            }
        }

        return raised;
    }

    private static string Credits(decimal value) => CreditText.Format(value);

    /// <summary>"November 2026": the month a budget notice's figures are for, so it stays true once the month has turned.</summary>
    public static string MonthName(DateTimeOffset at) => at.UtcDateTime.ToString("MMMM yyyy", CultureInfo.InvariantCulture);
}
