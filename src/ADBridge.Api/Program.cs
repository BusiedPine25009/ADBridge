using Microsoft.Data.Sqlite;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddCors(options =>
{
    options.AddPolicy("Frontend", policy => policy
        .WithOrigins("http://localhost:5173", "http://127.0.0.1:5173")
        .AllowAnyHeader()
        .AllowAnyMethod());
});

var connectionString = builder.Configuration.GetConnectionString("Default")
    ?? "Data Source=./data/adbridge.db";

var app = builder.Build();

Directory.CreateDirectory(Path.GetDirectoryName(new SqliteConnectionStringBuilder(connectionString).DataSource) ?? "./data");
await using (var connection = new SqliteConnection(connectionString))
{
    await connection.OpenAsync();
    await using var command = connection.CreateCommand();
    command.CommandText = "CREATE TABLE IF NOT EXISTS app_metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);";
    await command.ExecuteNonQueryAsync();
}

app.UseCors("Frontend");
app.MapGet("/api/health", () => Results.Ok(new
{
    status = "ok",
    service = "ADBridge.Api",
    timestamp = DateTimeOffset.UtcNow
}));

app.Run();
