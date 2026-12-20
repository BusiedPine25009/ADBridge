using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ADBridge.Api.Migrations
{
    /// <inheritdoc />
    public partial class DealCancellationAndChatEvents : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "CancellationReason",
                table: "PlacementDeals",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "CancelledAtUtc",
                table: "PlacementDeals",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CancelledById",
                table: "PlacementDeals",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "IsSystem",
                table: "DealMessages",
                type: "INTEGER",
                nullable: false,
                defaultValue: false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CancellationReason",
                table: "PlacementDeals");

            migrationBuilder.DropColumn(
                name: "CancelledAtUtc",
                table: "PlacementDeals");

            migrationBuilder.DropColumn(
                name: "CancelledById",
                table: "PlacementDeals");

            migrationBuilder.DropColumn(
                name: "IsSystem",
                table: "DealMessages");
        }
    }
}
