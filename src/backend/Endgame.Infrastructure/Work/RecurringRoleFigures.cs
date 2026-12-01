using Endgame.Domain.Credits;
using Endgame.Domain.Workforce;
using Endgame.Infrastructure.Persistence;
using Endgame.Infrastructure.Tenancy;
using Microsoft.EntityFrameworkCore;

namespace Endgame.Infrastructure.Work;

/// <summary>
/// The one source of a recurring contractor role's history (real-stack review 6, #1 — Home and the hire page said "3
/// contractors briefed, 12 credits" (12.36 on the hire page), the Hiring panel "Briefed 12 times, 23 credits"): how many
/// times the role was briefed at one place in the last <see cref="WorkforceLimits.PromotionWindowDays"/> days, and what
/// those briefings cost, read when shown. The Hiring panel, a promotion proposal's reason (on its page, on Home's needs),
/// and the proposal raised when a contractor finishes all read it, in one unit ("times"), one window and one rounding
/// (<see cref="CreditText.Figure"/>).
/// </summary>
public sealed class RecurringRoleFigures(EndgameDbContext db, TenantSession session, TimeProvider clock)
{
    /// <summary>The start of the window the figures cover.</summary>
    public DateTimeOffset Since => clock.GetUtcNow().AddDays(-WorkforceLimits.PromotionWindowDays);

    /// <summary>The briefings of <paramref name="role"/> at exactly this place in the window, and what they cost.</summary>
    public async Task<(int Briefings, decimal Credits)> AtAsync(Guid organisationId, Guid? divisionId, Guid? projectId, Guid? appId, string role, CancellationToken cancellationToken)
    {
        session.UseOrganisation(organisationId);
        var since = Since;
        var lower = role.ToLowerInvariant();
        var ids = await db.Employees.AsNoTracking()
            .Where(e => e.OrganisationId == organisationId && e.Kind == EmployeeKinds.Contractor && e.CreatedAt >= since
                && e.DivisionId == divisionId && e.ProjectId == projectId && e.AppId == appId && e.Role.ToLower() == lower)
            .Select(e => e.Id)
            .ToArrayAsync(cancellationToken);
        return ids.Length == 0 ? (0, 0m) : (ids.Length, await CostAsync(organisationId, ids, since, cancellationToken));
    }

    /// <summary>What these contractors' billable work cost since <paramref name="since"/>.</summary>
    public async Task<decimal> CostAsync(Guid organisationId, Guid[] contractors, DateTimeOffset since, CancellationToken cancellationToken)
    {
        await using var command = await db.CommandAsync("""
            SELECT COALESCE(SUM(amount), 0) FROM credit_entries
            WHERE organisation_id = @org AND employee_id = ANY(@ids) AND kind IN ('settlement', 'hosting') AND billable AND created_at >= @since
            """, cancellationToken, Db.P("org", organisationId), new Npgsql.NpgsqlParameter("ids", NpgsqlTypes.NpgsqlDbType.Array | NpgsqlTypes.NpgsqlDbType.Uuid) { Value = contractors }, Db.P("since", since));
        return (decimal)(await command.ExecuteScalarAsync(cancellationToken) ?? 0m);
    }

    /// <summary>"Researcher contractors were briefed 12 times here in the last 30 days, costing 23 credits."</summary>
    public static string Briefed(string role, int briefings, decimal credits) =>
        $"{ContractorsOf(role)} were briefed {briefings} {(briefings == 1 ? "time" : "times")} here in the last {WorkforceLimits.PromotionWindowDays} days, costing {CreditText.Figure(credits)} {(CreditText.Figure(credits) == "1" ? "credit" : "credits")}.";

    /// <summary>"Data contractor" → "Data contractors"; "Researcher" → "Researcher contractors".</summary>
    public static string ContractorsOf(string role) =>
        role.Trim().EndsWith("contractor", StringComparison.OrdinalIgnoreCase) ? $"{role.Trim()}s" : $"{role.Trim()} contractors";

    /// <summary>A promotion proposal's reason, with the role's figures as they stand.</summary>
    public static string PromotionReason(string role, int briefings, decimal credits) =>
        $"{Briefed(role, briefings, credits)} Standing work is cheaper, and better remembered, done by an employee.";

    /// <summary>
    /// The reason a proposal is shown with: a promotion still waiting reads its role's figures as they stand now, so its page,
    /// Home's needs and the Hiring panel say the same; anything else (or a role no longer briefed here) as it was written.
    /// </summary>
    public async Task<string> ReasonAsync(Persistence.Records.HireProposalRecord h, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(h);
        // A person's own words for a hire they asked for are theirs: only the platform's sentence is read anew.
        if (h.Status != HireStatuses.Proposed || h.Trigger != HireTriggers.Promotion || h.RaisedByUserId is not null || h.ContractorRole is not { Length: > 0 } role)
        {
            return h.Reason;
        }

        var (briefings, credits) = await AtAsync(h.OrganisationId, h.DivisionId, h.ProjectId, h.AppId, role, cancellationToken);
        return briefings == 0 ? h.Reason : PromotionReason(role, briefings, credits);
    }
}
