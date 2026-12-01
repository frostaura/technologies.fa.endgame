using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Endgame.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class MemoryTimes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_employee_memory_changes_action",
                table: "employee_memory_changes");

            migrationBuilder.AddColumn<int>(
                name: "times",
                table: "employee_memories",
                type: "integer",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.AddCheckConstraint(
                name: "ck_employee_memory_changes_action",
                table: "employee_memory_changes",
                sql: "action IN ('added', 'corrected', 'merged', 'removed', 'archived', 'restored', 'reviewed', 'repeated')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_employee_memory_changes_action",
                table: "employee_memory_changes");

            migrationBuilder.DropColumn(
                name: "times",
                table: "employee_memories");

            migrationBuilder.AddCheckConstraint(
                name: "ck_employee_memory_changes_action",
                table: "employee_memory_changes",
                sql: "action IN ('added', 'corrected', 'merged', 'removed', 'archived', 'restored', 'reviewed')");
        }
    }
}
