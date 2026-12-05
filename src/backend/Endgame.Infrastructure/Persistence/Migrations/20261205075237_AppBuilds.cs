using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Endgame.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// What each published version of an app was built against (v17, the founder's decision on hosted-app rebuilds): the shared
    /// services' versions, so the app page can say "Update available" when a service it uses moves on, and its owner rebuilds it.
    /// </summary>
    public partial class AppBuilds : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "app_builds",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    organisation_id = table.Column<Guid>(type: "uuid", nullable: false),
                    app_id = table.Column<Guid>(type: "uuid", nullable: false),
                    version = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    services = table.Column<string>(type: "jsonb", nullable: false),
                    built_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_app_builds", x => x.id);
                    table.ForeignKey(
                        name: "FK_app_builds_apps_organisation_id_app_id",
                        columns: x => new { x.organisation_id, x.app_id },
                        principalTable: "apps",
                        principalColumns: new[] { "organisation_id", "id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_app_builds_organisation_id_app_id_version",
                table: "app_builds",
                columns: new[] { "organisation_id", "app_id", "version" },
                unique: true);

            // Row-level security on the new table (see TenancySql): an organisation's rows only.
            migrationBuilder.Sql(TenancySql.EnableFor(["app_builds"]));
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(TenancySql.DisableFor(["app_builds"]));
            migrationBuilder.DropTable(
                name: "app_builds");
        }
    }
}
