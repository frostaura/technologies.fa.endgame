using Endgame.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Endgame.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// Real-stack review 8, #31: the sweep that folds repeated memory entries (round seven) stamped each entry it kept with the
    /// moment it ran, so a whole memory read "16 minutes ago" under "Last review, 6 days ago". The sweep no longer does; this
    /// gives each entry it restamped its true time back: the latest change to it, or to an entry folded into it, other than
    /// the fold itself; its creation when there is none. Data only — the model does not change.
    /// </summary>
    [DbContext(typeof(EndgameDbContext))]
    [Migration("20261202090000_MemoryTrueTimes")]
    public partial class MemoryTrueTimes : Migration
    {
        /// <summary>The repair, kept here so a test can run it against rows shaped as the real stack's were.</summary>
        public const string RepairSql = """
                UPDATE employee_memories m
                SET updated_at = GREATEST(m.created_at, COALESCE((
                        SELECT MAX(c.at) FROM employee_memory_changes c
                        WHERE c.organisation_id = m.organisation_id
                          AND NOT (c.action = 'merged' AND c.by = 'platform')
                          AND (c.memory_id = m.id OR c.memory_id IN (
                                SELECT (f.value ->> 'id')::uuid
                                FROM employee_memory_changes fold, jsonb_array_elements(COALESCE(fold.detail -> 'from', '[]'::jsonb)) f
                                WHERE fold.organisation_id = m.organisation_id AND fold.memory_id = m.id AND fold.action = 'merged' AND fold.by = 'platform'
                                  AND (f.value ->> 'id') ~ '^[0-9a-f]+(-[0-9a-f]+)+$' AND length(f.value ->> 'id') = 36))), m.created_at))
                WHERE EXISTS (
                    SELECT 1 FROM employee_memory_changes c
                    WHERE c.organisation_id = m.organisation_id AND c.memory_id = m.id AND c.action = 'merged' AND c.by = 'platform' AND c.at = m.updated_at);
                """;

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(RepairSql);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The sweep's stamp was the defect; there is nothing to put back.
        }
    }
}
