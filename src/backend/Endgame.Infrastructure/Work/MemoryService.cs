using System.Text.Json.Nodes;
using Endgame.Application.Common;
using Endgame.Domain.Runs;
using Endgame.Domain.Workforce;
using Endgame.Infrastructure.Persistence;
using Endgame.Infrastructure.Persistence.Records;
using Endgame.Infrastructure.Tenancy;
using Endgame.Infrastructure.Tree;
using Microsoft.EntityFrameworkCore;
using static Endgame.Infrastructure.Persistence.Db;

namespace Endgame.Infrastructure.Work;

/// <summary>One curated memory entry, as the console and the Runner read it.</summary>
public sealed record MemoryEntryView(
    Guid Id,
    Guid EmployeeId,
    string Scope,
    string Title,
    string Body,
    string Kind,
    Guid? SourceRunId,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    DateTimeOffset? LastReviewedAt,
    bool Archived,
    int Times = 1,
    string Gist = "");

/// <summary>One line of the memory's change log.</summary>
public sealed record MemoryChangeView(Guid Id, Guid? MemoryId, string Action, string By, Guid? UserId, Guid? RunId, JsonNode? Detail, DateTimeOffset At);

/// <param name="Scope">Optional: where in the cascade it is about. Default: the run's scope, or the employee's.</param>
public sealed record MemoryInput(string? Title, string? Body, string? Kind, string? Scope);

public sealed record MemoryCorrection(string? Title, string? Body, string? Kind);

public sealed record MemoryMerge(IReadOnlyList<Guid>? From, string? Title, string? Body, string? Kind);

public sealed record MemoryRemoval(Guid Id, string? Why);

public sealed record MemoryReviewCorrection(Guid Id, string? Title, string? Body, string? Kind, string? Why);

/// <summary>What a review did: the entries it merged into, removed and corrected, and how many it kept as they were.</summary>
public sealed record MemoryReviewResult(Guid EmployeeId, Guid? RunId, IReadOnlyList<MemoryEntryView> Merged, IReadOnlyList<Guid> Removed, IReadOnlyList<MemoryEntryView> Corrected, int Kept, DateTimeOffset ReviewedAt);

/// <summary>
/// An employee's curated memory (spec: <i>curated, not accumulated</i>): written after a task, read
/// before the next, consolidated by a review that merges, prunes and corrects it, and open to the owner,
/// who may read, correct, add and remove entries. Keyed by employee and cascade scope, never by
/// directory (ARCH-002). Every change is in the append-only change log.
/// </summary>
public sealed class MemoryService(EndgameDbContext db, TenantSession session, ScopeResolver scopes, TimeProvider clock)
{
    public async Task<EmployeeRecord> EmployeeAsync(Guid organisationId, Guid employeeId, CancellationToken cancellationToken)
    {
        session.UseOrganisation(organisationId);
        return await db.Employees.AsNoTracking().SingleOrDefaultAsync(e => e.OrganisationId == organisationId && e.Id == employeeId, cancellationToken)
            ?? throw EndgameProblem.NotFound("The employee");
    }

    /// <summary>
    /// What an employee remembers that bears on a scope: entries about the scope, the levels above it and
    /// the levels beneath it. Entries about a sibling branch are left out. At most
    /// <see cref="WorkforceLimits.MaxMemoryPerRead"/>, most recently reviewed or written first.
    /// </summary>
    public async Task<IReadOnlyList<MemoryEntryView>> ForScopeAsync(Guid organisationId, Guid employeeId, ResolvedScope? scope, bool includeArchived, CancellationToken cancellationToken)
    {
        await EmployeeAsync(organisationId, employeeId, cancellationToken);
        var rows = await db.EmployeeMemories.AsNoTracking()
            .Where(m => m.OrganisationId == organisationId && m.EmployeeId == employeeId && (includeArchived || m.ArchivedAt == null))
            .OrderByDescending(m => m.LastReviewedAt ?? m.UpdatedAt)
            .ToListAsync(cancellationToken);
        if (scope is not null)
        {
            rows = rows.Where(m => scope.OnChain(m) || scope.Contains(m)).ToList();
        }

        var paths = await PathsAsync(organisationId, cancellationToken);
        return rows.Take(WorkforceLimits.MaxMemoryPerRead).Select(m => View(m, paths(m))).ToList();
    }

    public async Task<IReadOnlyList<MemoryChangeView>> ChangesAsync(Guid organisationId, Guid employeeId, int limit, CancellationToken cancellationToken)
    {
        await EmployeeAsync(organisationId, employeeId, cancellationToken);
        var rows = await db.EmployeeMemoryChanges.AsNoTracking()
            .Where(c => c.OrganisationId == organisationId && c.EmployeeId == employeeId)
            .OrderByDescending(c => c.At).ThenByDescending(c => c.Id)
            .Take(Math.Clamp(limit, 1, 500))
            .ToListAsync(cancellationToken);
        return rows.Select(c => new MemoryChangeView(c.Id, c.MemoryId, c.Action, c.By, c.UserId, c.RunId, JsonNode.Parse(c.DetailJson), c.At)).ToList();
    }

    /// <summary>The employee writes what it learned after a task (<paramref name="by"/> employee), or a person adds an entry.</summary>
    public async Task<IReadOnlyList<MemoryEntryView>> AddAsync(Guid organisationId, Guid employeeId, Guid? runId, IReadOnlyList<MemoryInput> entries, string by, Guid? userId, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(entries);
        if (entries.Count is 0 or > WorkforceLimits.MaxMemoryPerWrite)
        {
            throw EndgameProblem.Invalid($"Write 1 to {WorkforceLimits.MaxMemoryPerWrite} memory entries at a time.");
        }

        var employee = await EmployeeAsync(organisationId, employeeId, cancellationToken);
        if (employee.Status == EmployeeStatuses.Released)
        {
            throw EndgameProblem.Conflict($"{employee.Name} has been released; their memory is archived until a rehire.");
        }

        if (employee.Kind == EmployeeKinds.Contractor)
        {
            throw EndgameProblem.Invalid("A contractor keeps no memory: what it learned goes to the employee who briefed it, when it finishes.");
        }

        var defaultScope = runId is { } run
            ? await RunScopeAsync(organisationId, run, cancellationToken)
            : await scopes.ForRowAsync(employee.OrganisationId, employee.DivisionId, employee.ProjectId, employee.AppId, cancellationToken);
        var now = clock.GetUtcNow();
        var added = new List<EmployeeMemoryRecord>();
        var repeated = new List<EmployeeMemoryRecord>();
        // What the employee or the platform writes is distilled to a person's sentence and kept once: a lesson learned
        // again is the entry it repeats, counted, never a second card (real-stack review 5, #1). A person's words are theirs.
        var distil = by != MemoryActors.Person;
        session.UseOrganisation(organisationId);
        var live = distil
            ? await db.EmployeeMemories.Where(m => m.OrganisationId == organisationId && m.EmployeeId == employeeId && m.ArchivedAt == null).ToListAsync(cancellationToken)
            : [];
        foreach (var entry in entries)
        {
            var (inTitle, inBody) = distil ? MemoryText.Distil(entry.Title, entry.Body) : (entry.Title, entry.Body);
            var (title, body, kind) = Validate(inTitle, inBody, entry.Kind ?? MemoryKinds.Fact);
            var about = entry.Scope is { Length: > 0 } s ? await scopes.RequireAsync(s, cancellationToken) : defaultScope;
            if (about.OrganisationId != organisationId)
            {
                throw EndgameProblem.Invalid("A memory entry is about a place in the employee's own organisation.");
            }

            var same = distil ? Repeats(live.Concat(added), kind, about.DivisionId, about.ProjectId, about.AppId, title, body) : null;
            // The same heading about the same place is the same entry: what this one adds goes into its body, never a second
            // card under an identical title (real-stack review 7, #22 — three "Looked for existing products: …" rows).
            var titled = distil && same is null ? Titled(live.Concat(added), kind, about.DivisionId, about.ProjectId, about.AppId, title) : null;
            if (titled is not null)
            {
                MergeBody(titled, body);
            }

            same ??= titled;
            if (same is not null)
            {
                same.Times += 1;
                same.UpdatedAt = now;
                same.SourceRunId = runId ?? same.SourceRunId;
                if (!added.Contains(same) && !repeated.Contains(same))
                {
                    repeated.Add(same);
                }

                continue;
            }

            added.Add(new EmployeeMemoryRecord
            {
                Id = Guid.NewGuid(),
                OrganisationId = organisationId,
                DivisionId = about.DivisionId,
                ProjectId = about.ProjectId,
                AppId = about.AppId,
                EmployeeId = employeeId,
                Title = title,
                Body = body,
                Gist = MemoryText.Gist(title, body),
                Kind = kind,
                SourceRunId = runId,
                CreatedAt = now,
                UpdatedAt = now,
            });
        }

        db.EmployeeMemories.AddRange(added);
        db.EmployeeMemoryChanges.AddRange(added.Select(m => Change(m, MemoryActions.Added, by, userId, runId, new JsonObject { ["title"] = m.Title, ["kind"] = m.Kind }, now)));
        db.EmployeeMemoryChanges.AddRange(repeated.Select(m => Change(m, MemoryActions.Repeated, by, userId, runId, new JsonObject { ["title"] = m.Title, ["kind"] = m.Kind, ["times"] = m.Times }, now)));
        await db.SaveChangesAsync(cancellationToken);
        db.ChangeTracker.Clear();
        var paths = await PathsAsync(organisationId, cancellationToken);
        return added.Concat(repeated).Select(m => View(m, paths(m))).ToList();
    }

    /// <summary>
    /// The entry a new one repeats, if any: of the same kind, about the same place, saying the same thing in nearly the
    /// same words (<see cref="MemoryText.Same"/>). Entries written before distilling are compared as a person reads them.
    /// </summary>
    public static EmployeeMemoryRecord? Repeats(IEnumerable<EmployeeMemoryRecord> entries, string kind, Guid? divisionId, Guid? projectId, Guid? appId, string title, string body)
    {
        ArgumentNullException.ThrowIfNull(entries);
        return entries.FirstOrDefault(m =>
        {
            if (m.Kind != kind || m.DivisionId != divisionId || m.ProjectId != projectId || m.AppId != appId)
            {
                return false;
            }

            var (t, b) = MemoryText.Distil(m.Title, m.Body);
            return MemoryText.Same(t, b, title, body);
        });
    }

    /// <summary>The entry of the same kind, about the same place, under the same heading (case and spacing aside), if any.</summary>
    public static EmployeeMemoryRecord? Titled(IEnumerable<EmployeeMemoryRecord> entries, string kind, Guid? divisionId, Guid? projectId, Guid? appId, string title)
    {
        ArgumentNullException.ThrowIfNull(entries);
        var heading = Heading(title);
        return entries.FirstOrDefault(m => m.Kind == kind && m.DivisionId == divisionId && m.ProjectId == projectId && m.AppId == appId
            && Heading(MemoryText.Distil(m.Title, m.Body).Title) == heading);
    }

    /// <summary>A heading as two entries are compared by it: its words, lower-cased, one space apart, with no closing stop.</summary>
    private static string Heading(string title) =>
        string.Join(' ', MemoryText.Readable(title).TrimEnd('.', '…', ' ').ToLowerInvariant().Split(' ', StringSplitOptions.RemoveEmptyEntries));

    /// <summary>
    /// What a second entry under the same heading adds, joined to the first's body: nothing when it says nothing new, and
    /// never past <see cref="WorkforceLimits.MaxMemoryBody"/>, cut between sentences. The gist follows the body.
    /// </summary>
    public static void MergeBody(EmployeeMemoryRecord into, string body)
    {
        ArgumentNullException.ThrowIfNull(into);
        var add = MemoryText.Readable(body);
        var have = MemoryText.Readable(into.Body);
        if (add.Length == 0 || have.Contains(add, StringComparison.OrdinalIgnoreCase) || MemoryText.Same("", have, "", add)
            || string.Equals(add.TrimEnd('.'), MemoryText.Readable(into.Title).TrimEnd('.'), StringComparison.OrdinalIgnoreCase))
        {
            return;
        }

        if (have.Length == 0 || string.Equals(have.TrimEnd('.'), MemoryText.Readable(into.Title).TrimEnd('.'), StringComparison.OrdinalIgnoreCase))
        {
            // A body that only repeated its heading says nothing: the new words stand in for it.
            into.Body = Fit(add);
        }
        else
        {
            var joined = $"{(have.EndsWith('.') || have.EndsWith('…') || have.EndsWith('!') || have.EndsWith('?') ? have : have + ".")} {add}";
            into.Body = joined.Length <= WorkforceLimits.MaxMemoryBody ? joined : have;
        }

        into.Gist = MemoryText.Gist(into.Title, into.Body);
    }

    private static string Fit(string text) => text.Length <= WorkforceLimits.MaxMemoryBody ? text : text[..WorkforceLimits.MaxMemoryBody];

    /// <summary>A released employee's memory is archived and cannot be written until a rehire (UC-113 A1).</summary>
    private static void RequireWritable(EmployeeRecord employee)
    {
        if (employee.Status == EmployeeStatuses.Released)
        {
            throw EndgameProblem.Conflict($"{employee.Name} has been released; their memory is archived until a rehire.");
        }
    }

    /// <summary>A person corrects an entry.</summary>
    public async Task<MemoryEntryView> CorrectAsync(Guid organisationId, Guid employeeId, Guid memoryId, MemoryCorrection correction, Guid userId, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(correction);
        RequireWritable(await EmployeeAsync(organisationId, employeeId, cancellationToken));
        var row = await RequireEntryAsync(organisationId, employeeId, memoryId, cancellationToken);
        var now = clock.GetUtcNow();
        var detail = Apply(row, correction.Title, correction.Body, correction.Kind, now);
        db.EmployeeMemoryChanges.Add(Change(row, MemoryActions.Corrected, MemoryActors.Person, userId, null, detail, now));
        await db.SaveChangesAsync(cancellationToken);
        db.ChangeTracker.Clear();
        return View(row, (await PathsAsync(organisationId, cancellationToken))(row));
    }

    /// <summary>A person removes an entry. Its history stays in the change log.</summary>
    public async Task RemoveAsync(Guid organisationId, Guid employeeId, Guid memoryId, string? why, Guid userId, CancellationToken cancellationToken)
    {
        RequireWritable(await EmployeeAsync(organisationId, employeeId, cancellationToken));
        var row = await RequireEntryAsync(organisationId, employeeId, memoryId, cancellationToken);
        db.EmployeeMemories.Remove(row);
        db.EmployeeMemoryChanges.Add(Change(row, MemoryActions.Removed, MemoryActors.Person, userId, null, new JsonObject { ["title"] = row.Title, ["body"] = row.Body, ["why"] = why }, clock.GetUtcNow()));
        await db.SaveChangesAsync(cancellationToken);
        db.ChangeTracker.Clear();
    }

    /// <summary>
    /// A review run's result, applied in one transaction: entries merged into one, entries removed as
    /// stale, entries corrected; every entry left is stamped as reviewed. Each change is logged with why.
    /// </summary>
    public async Task<MemoryReviewResult> ReviewAsync(Guid organisationId, Guid employeeId, Guid? runId, IReadOnlyList<MemoryMerge> merged, IReadOnlyList<MemoryRemoval> removed, IReadOnlyList<MemoryReviewCorrection> corrected, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(merged);
        ArgumentNullException.ThrowIfNull(removed);
        ArgumentNullException.ThrowIfNull(corrected);
        var employee = await EmployeeAsync(organisationId, employeeId, cancellationToken);
        if (employee.Status == EmployeeStatuses.Released)
        {
            throw EndgameProblem.Conflict($"{employee.Name} has been released; their memory is archived.");
        }

        var now = clock.GetUtcNow();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await session.ApplyAsync(db, cancellationToken);
        var live = await db.EmployeeMemories
            .Where(m => m.OrganisationId == organisationId && m.EmployeeId == employeeId && m.ArchivedAt == null)
            .ToDictionaryAsync(m => m.Id, cancellationToken);
        var touched = new HashSet<Guid>();
        EmployeeMemoryRecord Take(Guid id) => touched.Add(id) && live.TryGetValue(id, out var row)
            ? row
            : throw EndgameProblem.Invalid($"Memory entry {id} is not one of this employee's live entries, or the review names it twice.");

        var mergedRows = new List<EmployeeMemoryRecord>();
        foreach (var merge in merged)
        {
            var from = (merge.From ?? []).Select(Take).ToList();
            if (from.Count < 2)
            {
                throw EndgameProblem.Invalid("A merge combines at least two entries into one.");
            }

            var (title, body, kind) = Validate(merge.Title, merge.Body, merge.Kind ?? from[0].Kind);
            // About the deepest place every merged entry shares.
            var shared = from.Aggregate((a, b) => new EmployeeMemoryRecord
            {
                DivisionId = a.DivisionId == b.DivisionId ? a.DivisionId : null,
                ProjectId = a.DivisionId == b.DivisionId && a.ProjectId == b.ProjectId ? a.ProjectId : null,
                AppId = a.DivisionId == b.DivisionId && a.ProjectId == b.ProjectId && a.AppId == b.AppId ? a.AppId : null,
            });
            var into = new EmployeeMemoryRecord
            {
                Id = Guid.NewGuid(),
                OrganisationId = organisationId,
                DivisionId = shared.DivisionId,
                ProjectId = shared.ProjectId,
                AppId = shared.AppId,
                EmployeeId = employeeId,
                Title = title,
                Body = body,
                Gist = MemoryText.Gist(title, body),
                Kind = kind,
                SourceRunId = runId,
                CreatedAt = now,
                UpdatedAt = now,
                LastReviewedAt = now,
                Times = from.Sum(f => Math.Max(1, f.Times)),
            };
            db.EmployeeMemories.Add(into);
            db.EmployeeMemories.RemoveRange(from);
            db.EmployeeMemoryChanges.Add(Change(into, MemoryActions.Merged, MemoryActors.Review, null, runId, new JsonObject
            {
                ["from"] = new JsonArray(from.Select(f => (JsonNode)new JsonObject { ["id"] = f.Id.ToString(), ["title"] = f.Title, ["body"] = f.Body }).ToArray()),
                ["title"] = title,
            }, now));
            mergedRows.Add(into);
        }

        var removedIds = new List<Guid>();
        foreach (var removal in removed)
        {
            var row = Take(removal.Id);
            db.EmployeeMemories.Remove(row);
            db.EmployeeMemoryChanges.Add(Change(row, MemoryActions.Removed, MemoryActors.Review, null, runId, WithWhy(new JsonObject { ["title"] = row.Title, ["body"] = row.Body }, removal.Why), now));
            removedIds.Add(row.Id);
        }

        var correctedRows = new List<EmployeeMemoryRecord>();
        foreach (var correction in corrected)
        {
            var row = Take(correction.Id);
            var detail = Apply(row, correction.Title, correction.Body, correction.Kind, now);
            WithWhy(detail, correction.Why);
            row.LastReviewedAt = now;
            db.EmployeeMemoryChanges.Add(Change(row, MemoryActions.Corrected, MemoryActors.Review, null, runId, detail, now));
            correctedRows.Add(row);
        }

        var kept = live.Values.Where(r => !touched.Contains(r.Id)).ToList();
        foreach (var row in kept)
        {
            row.LastReviewedAt = now;
        }

        db.EmployeeMemoryChanges.Add(new EmployeeMemoryChangeRecord
        {
            Id = Guid.NewGuid(),
            OrganisationId = organisationId,
            EmployeeId = employeeId,
            Action = MemoryActions.Reviewed,
            By = MemoryActors.Review,
            RunId = runId,
            DetailJson = new JsonObject { ["merged"] = mergedRows.Count, ["removed"] = removedIds.Count, ["corrected"] = correctedRows.Count, ["kept"] = kept.Count }.ToJsonString(),
            At = now,
        });
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        db.ChangeTracker.Clear();
        var paths = await PathsAsync(organisationId, cancellationToken);
        return new MemoryReviewResult(employeeId, runId, mergedRows.Select(m => View(m, paths(m))).ToList(), removedIds, correctedRows.Select(m => View(m, paths(m))).ToList(), kept.Count, now);
    }

    /// <summary>
    /// What research learned about an idea is about the app the idea became, once it has one (real-stack review 7, #22 —
    /// every research note read "About FrostAura", the level the research ran at, long after the idea was built in Community).
    /// Entries a research run of the idea wrote, still about a level above the app on its own branch, move to the app.
    /// <paramref name="ideaId"/> limits it to one idea (a build being placed); null repairs every organisation (the sweep).
    /// Returns how many entries moved.
    /// </summary>
    public async Task<int> PlaceResearchAsync(Guid? organisationId, Guid? ideaId, CancellationToken cancellationToken)
    {
        if (organisationId is { } org)
        {
            session.UseOrganisation(org);
        }
        else
        {
            session.UseSystem();
        }

        var moved = await MoveResearchAsync(db, organisationId, ideaId, cancellationToken);
        if (organisationId is null)
        {
            session.Clear();
        }

        return moved;
    }

    /// <summary><see cref="PlaceResearchAsync"/>'s statement, run in the caller's session (and transaction, when it has one).</summary>
    public static async Task<int> MoveResearchAsync(EndgameDbContext db, Guid? organisationId, Guid? ideaId, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(db);
        await using var command = await db.CommandAsync("""
            UPDATE employee_memories m SET division_id = b.division_id, project_id = b.project_id, app_id = b.app_id
            FROM runs src
            JOIN LATERAL (SELECT division_id, project_id, app_id FROM runs b
                          WHERE b.organisation_id = src.organisation_id AND b.idea_id = src.idea_id AND b.kind = 'build' AND b.app_id IS NOT NULL
                          ORDER BY b.created_at DESC LIMIT 1) b ON TRUE
            WHERE m.organisation_id = src.organisation_id AND m.source_run_id = src.id AND src.kind = 'research' AND src.idea_id IS NOT NULL
              AND (@org::uuid IS NULL OR m.organisation_id = @org::uuid) AND (@idea::uuid IS NULL OR src.idea_id = @idea::uuid)
              AND m.app_id IS NULL AND (m.division_id IS NULL OR m.division_id = b.division_id) AND (m.project_id IS NULL OR m.project_id = b.project_id)
            """, cancellationToken, P("org", organisationId), P("idea", ideaId));
        return await command.ExecuteNonQueryAsync(cancellationToken);
    }

    /// <summary>
    /// Entries kept from before same-titled entries were merged at write (real-stack review 7, #22): live entries of one
    /// employee, of one kind, about one place, under one heading, become the oldest of them — the others' bodies joined to
    /// it, their counts added, the change logged as merged by Endgame. Idempotent; runs as the platform, across
    /// organisations. Returns how many entries were folded into another.
    /// </summary>
    public async Task<int> CollapseDuplicatesAsync(CancellationToken cancellationToken)
    {
        session.UseSystem();
        var groups = new List<(Guid Organisation, Guid Employee)>();
        await using (var command = await db.CommandAsync("""
            SELECT DISTINCT organisation_id, employee_id FROM employee_memories WHERE archived_at IS NULL
            GROUP BY organisation_id, employee_id, kind, division_id, project_id, app_id, lower(btrim(title, ' .…'))
            HAVING COUNT(*) > 1
            """, cancellationToken))
        await using (var reader = await command.ExecuteReaderAsync(cancellationToken))
        {
            while (await reader.ReadAsync(cancellationToken))
            {
                groups.Add((reader.GetGuid(0), reader.GetGuid(1)));
            }
        }

        var folded = 0;
        var now = clock.GetUtcNow();
        foreach (var (org, employee) in groups.Distinct())
        {
            session.UseOrganisation(org);
            var live = await db.EmployeeMemories.Where(m => m.OrganisationId == org && m.EmployeeId == employee && m.ArchivedAt == null)
                .OrderBy(m => m.CreatedAt).ThenBy(m => m.Id).ToListAsync(cancellationToken);
            foreach (var same in live.GroupBy(m => (m.Kind, m.DivisionId, m.ProjectId, m.AppId, Heading(m.Title))).Where(g => g.Count() > 1))
            {
                var into = same.First();
                var from = same.Skip(1).ToList();
                foreach (var other in from)
                {
                    MergeBody(into, other.Body);
                    into.Times = Math.Max(1, into.Times) + Math.Max(1, other.Times);
                }

                // Folding is housekeeping, not news: the entry keeps the time of the latest entry it now holds, never the sweep's
                // (real-stack review 8, #31 — every entry of Iris's memory read "16 minutes ago" after the sweep folded them).
                into.UpdatedAt = from.Select(f => f.UpdatedAt).Append(into.UpdatedAt).Max();
                db.EmployeeMemories.RemoveRange(from);
                db.EmployeeMemoryChanges.Add(Change(into, MemoryActions.Merged, MemoryActors.Platform, null, null, new JsonObject
                {
                    ["from"] = new JsonArray(from.Select(f => (JsonNode)new JsonObject { ["id"] = f.Id.ToString(), ["title"] = f.Title, ["body"] = f.Body }).ToArray()),
                    ["title"] = into.Title,
                    ["why"] = "The same heading about the same place, kept once.",
                }, now));
                folded += from.Count;
            }

            await db.SaveChangesAsync(cancellationToken);
            db.ChangeTracker.Clear();
        }

        session.Clear();
        return folded;
    }

    /// <summary>Release archives the memory (kept, not read); a rehire restores it, so a rehire is not a cold start.</summary>
    internal async Task<int> ArchiveAsync(Guid organisationId, Guid employeeId, bool archive, CancellationToken cancellationToken)
    {
        var now = clock.GetUtcNow();
        var changed = archive
            ? await db.EmployeeMemories.Where(m => m.OrganisationId == organisationId && m.EmployeeId == employeeId && m.ArchivedAt == null)
                .ExecuteUpdateAsync(s => s.SetProperty(m => m.ArchivedAt, now), cancellationToken)
            : await db.EmployeeMemories.Where(m => m.OrganisationId == organisationId && m.EmployeeId == employeeId && m.ArchivedAt != null)
                .ExecuteUpdateAsync(s => s.SetProperty(m => m.ArchivedAt, (DateTimeOffset?)null), cancellationToken);
        db.EmployeeMemoryChanges.Add(new EmployeeMemoryChangeRecord
        {
            Id = Guid.NewGuid(),
            OrganisationId = organisationId,
            EmployeeId = employeeId,
            Action = archive ? MemoryActions.Archived : MemoryActions.Restored,
            By = MemoryActors.Platform,
            DetailJson = new JsonObject { ["entries"] = changed }.ToJsonString(),
            At = now,
        });
        await db.SaveChangesAsync(cancellationToken);
        db.ChangeTracker.Clear();
        return changed;
    }

    /// <summary>Organisation-wide lookups that turn a row's path ids into its scope path without a query per row.</summary>
    internal async Task<Func<IScopedRecord, string>> PathsAsync(Guid organisationId, CancellationToken cancellationToken)
    {
        session.UseOrganisation(organisationId);
        var org = await db.Organisations.AsNoTracking().Where(o => o.Id == organisationId).Select(o => o.Slug).SingleAsync(cancellationToken);
        var divisions = await db.Divisions.AsNoTracking().Where(d => d.OrganisationId == organisationId).ToDictionaryAsync(d => d.Id, d => d.Slug, cancellationToken);
        var projects = await db.Projects.AsNoTracking().Where(p => p.OrganisationId == organisationId).ToDictionaryAsync(p => p.Id, p => p.Slug, cancellationToken);
        var apps = await db.Apps.AsNoTracking().Where(a => a.OrganisationId == organisationId).ToDictionaryAsync(a => a.Id, a => a.Slug, cancellationToken);
        return r => string.Join('/', new[]
        {
            org,
            r.DivisionId is { } d ? divisions[d] : null,
            r.ProjectId is { } p ? projects[p] : null,
            r.AppId is { } a ? apps[a] : null,
        }.OfType<string>());
    }

    private async Task<ResolvedScope> RunScopeAsync(Guid organisationId, Guid runId, CancellationToken cancellationToken)
    {
        var run = await db.Runs.AsNoTracking().SingleOrDefaultAsync(r => r.OrganisationId == organisationId && r.Id == runId, cancellationToken)
            ?? throw EndgameProblem.NotFound("The run in this organisation");
        return await scopes.ForRowAsync(run.OrganisationId, run.DivisionId, run.ProjectId, run.AppId, cancellationToken);
    }

    private async Task<EmployeeMemoryRecord> RequireEntryAsync(Guid organisationId, Guid employeeId, Guid memoryId, CancellationToken cancellationToken)
    {
        session.UseOrganisation(organisationId);
        return await db.EmployeeMemories.SingleOrDefaultAsync(m => m.OrganisationId == organisationId && m.EmployeeId == employeeId && m.Id == memoryId, cancellationToken)
            ?? throw EndgameProblem.NotFound("The memory entry");
    }

    private static JsonObject Apply(EmployeeMemoryRecord row, string? title, string? body, string? kind, DateTimeOffset now)
    {
        if (title is null && body is null && kind is null)
        {
            throw EndgameProblem.Invalid("Send a new title, body or kind.");
        }

        var (t, b, k) = Validate(title ?? row.Title, body ?? row.Body, kind ?? row.Kind);
        var detail = new JsonObject
        {
            ["before"] = new JsonObject { ["title"] = row.Title, ["body"] = row.Body, ["kind"] = row.Kind },
            ["after"] = new JsonObject { ["title"] = t, ["body"] = b, ["kind"] = k },
        };
        row.Title = t;
        row.Body = b;
        row.Gist = MemoryText.Gist(t, b);
        row.Kind = k;
        row.UpdatedAt = now;
        return detail;
    }

    private static (string Title, string Body, string Kind) Validate(string? title, string? body, string kind)
    {
        // Written as a person reads it, whoever wrote it (MemoryText): no cut marker, no code ticks.
        var t = MemoryText.Readable(title);
        var b = MemoryText.Readable(body);
        if (t.Length is 0 or > WorkforceLimits.MaxMemoryTitle || b.Length is 0 or > WorkforceLimits.MaxMemoryBody)
        {
            throw EndgameProblem.Invalid($"A memory entry has a title of 1 to {WorkforceLimits.MaxMemoryTitle} characters and a body of 1 to {WorkforceLimits.MaxMemoryBody}.");
        }

        if (!MemoryKinds.All.Contains(kind))
        {
            throw EndgameProblem.Invalid($"A memory entry's kind is one of {string.Join(", ", MemoryKinds.All)}.");
        }

        return (t, b, kind);
    }

    /// <summary>Adds the reason a review gave; none is stored when it gave none, so the log never quotes a reason nobody said.</summary>
    private static JsonObject WithWhy(JsonObject detail, string? why)
    {
        if (!string.IsNullOrWhiteSpace(why))
        {
            detail["why"] = why.Trim();
        }

        return detail;
    }

    private static EmployeeMemoryChangeRecord Change(EmployeeMemoryRecord row, string action, string by, Guid? userId, Guid? runId, JsonObject detail, DateTimeOffset at) => new()
    {
        Id = Guid.NewGuid(),
        OrganisationId = row.OrganisationId,
        EmployeeId = row.EmployeeId,
        MemoryId = row.Id,
        Action = action,
        By = by,
        UserId = userId,
        RunId = runId,
        DetailJson = detail.ToJsonString(),
        At = at,
    };

    /// <summary>
    /// Served as a person reads it (MemoryText) — entries kept from before that rule too: the note as written (Technical
    /// mode) and its one plain line (Normal mode), worked out here for an entry stored before the gist was.
    /// </summary>
    public static MemoryEntryView View(EmployeeMemoryRecord m, string scope) => new(
        m.Id, m.EmployeeId, scope, MemoryText.Readable(m.Title), MemoryText.Readable(m.Body), m.Kind, m.SourceRunId, m.CreatedAt, m.UpdatedAt, m.LastReviewedAt, m.ArchivedAt is not null, Math.Max(1, m.Times),
        m.Gist is { Length: > 0 } gist ? gist : MemoryText.Gist(m.Title, m.Body));
}
