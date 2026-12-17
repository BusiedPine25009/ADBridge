using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ADBridge.Api.Migrations
{
    /// <inheritdoc />
    public partial class PlacementPublicationHistory : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "WasPublished",
                table: "Placements",
                type: "INTEGER",
                nullable: false,
                defaultValue: false);

            // Older unpublished placements have no history flag. Backfill where a record
            // could only have been created while the placement was published.
            migrationBuilder.Sql("""
                UPDATE "Placements"
                SET "WasPublished" = 1
                WHERE "IsPublished" = 1
                   OR EXISTS (SELECT 1 FROM "PlacementOffers" WHERE "PlacementId" = "Placements"."Id")
                   OR EXISTS (SELECT 1 FROM "PlacementAnnouncement" WHERE "PlacementId" = "Placements"."Id")
                   OR EXISTS (SELECT 1 FROM "PortfolioEntries" WHERE "PlacementId" = "Placements"."Id");
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "WasPublished",
                table: "Placements");
        }
    }
}
