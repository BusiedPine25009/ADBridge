using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ADBridge.Api.Migrations
{
    /// <inheritdoc />
    public partial class DealSubmissionPhotos : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "DealSubmissionPhotos",
                columns: table => new
                {
                    PhotoId = table.Column<Guid>(type: "TEXT", nullable: false),
                    SubmissionId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Position = table.Column<int>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DealSubmissionPhotos", x => x.PhotoId);
                    table.ForeignKey(
                        name: "FK_DealSubmissionPhotos_DealSubmissions_SubmissionId",
                        column: x => x.SubmissionId,
                        principalTable: "DealSubmissions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_DealSubmissionPhotos_SharedPhotos_PhotoId",
                        column: x => x.PhotoId,
                        principalTable: "SharedPhotos",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_DealSubmissionPhotos_SubmissionId_Position",
                table: "DealSubmissionPhotos",
                columns: new[] { "SubmissionId", "Position" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "DealSubmissionPhotos");
        }
    }
}
