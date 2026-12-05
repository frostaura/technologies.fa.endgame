using System.Text;
using Endgame.Infrastructure.Persistence;
using Npgsql;
using NpgsqlTypes;

namespace Endgame.Infrastructure.Tree;

/// <summary>
/// Whether a division, project or app could be deleted now, as one read instead of a trial delete per node (v17, the
/// <c>/api/tree</c> cost): a node is deletable when no row refers to it through a restricting foreign key, other than the
/// settings and grants set on it, which <see cref="TreeService.DeleteAsync"/> removes with it. The references are read from
/// the database's own catalogue once per process, so the answer stays the database's: a table added by a later migration
/// holds its node here the moment it holds it for the delete itself.
/// </summary>
/// <remarks>
/// A reference that cascades (none does today) could hold a node through the rows it would delete, which a direct read
/// cannot see. While one exists, <see cref="Exact"/> is false and the caller falls back to the trial delete, so the two
/// answers never part.
/// </remarks>
internal sealed class DeletionRule
{
    /// <summary>Removed with the node itself (<see cref="TreeService"/>'s <c>RemoveAsync</c>), so they never hold it.</summary>
    private static readonly HashSet<string> RemovedWithNode = new(StringComparer.Ordinal) { "cascade_entries", "memberships" };

    private static readonly SemaphoreSlim Loading = new(1, 1);
    private static volatile DeletionRule? loaded;

    private readonly IReadOnlyDictionary<string, string> queries;

    private DeletionRule(IReadOnlyDictionary<string, string> queries, bool exact)
    {
        this.queries = queries;
        Exact = exact;
    }

    /// <summary>One row referring to a tree table: its table, the column that holds the node's id, and every column of the key.</summary>
    internal sealed record Reference(string Table, string Target, string Column, IReadOnlyList<string> Columns, char OnDelete);

    /// <summary>False while some reference cascades: then only the trial delete answers exactly.</summary>
    public bool Exact { get; }

    /// <summary>The rule for this database, read from its catalogue the first time it is asked for.</summary>
    public static async Task<DeletionRule> ForAsync(EndgameDbContext db, CancellationToken cancellationToken)
    {
        if (loaded is { } rule)
        {
            return rule;
        }

        await Loading.WaitAsync(cancellationToken);
        try
        {
            return loaded ??= Build(await ReferencesAsync(db, cancellationToken));
        }
        finally
        {
            Loading.Release();
        }
    }

    /// <summary>Every foreign key that refers to a division, a project or an app, from the catalogue.</summary>
    internal static async Task<IReadOnlyList<Reference>> ReferencesAsync(EndgameDbContext db, CancellationToken cancellationToken)
    {
        await using var command = await db.CommandAsync("""
            SELECT cl.relname, tg.relname, c.confdeltype::text,
                   (SELECT a.attname FROM unnest(c.conkey, c.confkey) AS k(child, parent)
                      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.child
                      JOIN pg_attribute pa ON pa.attrelid = c.confrelid AND pa.attnum = k.parent
                     WHERE pa.attname = 'id'),
                   ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY AS k(child, n)
                      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.child ORDER BY k.n)
            FROM pg_constraint c
            JOIN pg_class cl ON cl.oid = c.conrelid
            JOIN pg_class tg ON tg.oid = c.confrelid
            JOIN pg_namespace n ON n.oid = tg.relnamespace
            WHERE c.contype = 'f' AND n.nspname = current_schema() AND tg.relname IN ('divisions', 'projects', 'apps')
            ORDER BY tg.relname, cl.relname, c.conname
            """, cancellationToken);
        var references = new List<Reference>();
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        while (await reader.ReadAsync(cancellationToken))
        {
            references.Add(new Reference(reader.GetString(0), reader.GetString(1), reader.GetString(3), reader.GetFieldValue<string[]>(4), reader.GetString(2)[0]));
        }

        return references;
    }

    /// <summary>
    /// The rule from the references: per tree table, a query keeping the ids nothing restricting refers to. A composite key is
    /// only enforced when none of its columns is null (MATCH SIMPLE), so a row counts only then — as it does for the delete.
    /// </summary>
    internal static DeletionRule Build(IReadOnlyList<Reference> references)
    {
        var holding = references.Where(r => r.OnDelete is 'a' or 'r' && !RemovedWithNode.Contains(r.Table)).ToList();
        var queries = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var target in new[] { "divisions", "projects", "apps" })
        {
            var sql = new StringBuilder($"SELECT t.id FROM {Quote(target)} t WHERE t.organisation_id = @org AND t.id = ANY(@ids)");
            foreach (var r in holding.Where(r => r.Target == target))
            {
                sql.Append($"\n  AND NOT EXISTS (SELECT 1 FROM {Quote(r.Table)} x WHERE x.{Quote(r.Column)} = t.id");
                foreach (var column in r.Columns.Where(c => c != r.Column))
                {
                    sql.Append($" AND x.{Quote(column)} IS NOT NULL");
                }

                sql.Append(')');
            }

            queries[target] = sql.ToString();
        }

        return new DeletionRule(queries, references.All(r => r.OnDelete is 'a' or 'r' or 'n' or 'd'));
    }

    /// <summary>The query for one tree table; for tests and the bench.</summary>
    internal string QueryFor(string target) => queries[target];

    /// <summary>Of the given divisions, projects and apps of one organisation, those that could be deleted now.</summary>
    public async Task<HashSet<Guid>> DeletableAsync(EndgameDbContext db, Guid organisationId, IReadOnlyCollection<Guid> divisions, IReadOnlyCollection<Guid> projects,
        IReadOnlyCollection<Guid> apps, CancellationToken cancellationToken)
    {
        var deletable = new HashSet<Guid>();
        foreach (var (target, ids) in new[] { ("divisions", divisions), ("projects", projects), ("apps", apps) })
        {
            if (ids.Count == 0)
            {
                continue;
            }

            await using var command = await db.CommandAsync(queries[target], cancellationToken,
                Db.P("org", organisationId), new NpgsqlParameter("ids", NpgsqlDbType.Array | NpgsqlDbType.Uuid) { Value = ids.ToArray() });
            await using var reader = await command.ExecuteReaderAsync(cancellationToken);
            while (await reader.ReadAsync(cancellationToken))
            {
                deletable.Add(reader.GetGuid(0));
            }
        }

        return deletable;
    }

    private static string Quote(string identifier) => $"\"{identifier.Replace("\"", "\"\"", StringComparison.Ordinal)}\"";
}
