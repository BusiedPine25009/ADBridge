// Точка входа ASP.NET Core: конфигурация сервисов, SQLite, Identity, запуск миграций и регистрация маршрутов API.
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ADBridge.Api.Authentication;
using ADBridge.Api.Contracts;
using ADBridge.Api.Data;
using ADBridge.Api.Development;
using ADBridge.Api.Matching;
using ADBridge.Api.Workspace;
using ADBridge.Api.Support;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

var seedDemo = args.SequenceEqual(["--seed-demo"]);
var builder = WebApplication.CreateBuilder(seedDemo ? [] : args);
if (seedDemo)
{
    if (!builder.Environment.IsDevelopment())
    {
        Console.Error.WriteLine("Демо-аккаунты можно подготовить только в режиме Development.");
        Environment.ExitCode = 1;
        return;
    }
    builder.Logging.ClearProviders();
}

// Строка подключения указывает на файл SQLite; при запуске в Docker путь приходит из Compose.
var connectionString = builder.Configuration.GetConnectionString("Default")
    ?? "Data Source=./data/adbridge.db";
var sqliteSettings = new SqliteConnectionStringBuilder(connectionString);
if (!string.Equals(sqliteSettings.DataSource, ":memory:", StringComparison.OrdinalIgnoreCase))
{
    Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(sqliteSettings.DataSource))!);
}

builder.Services.AddDbContext<AppDbContext>(options => options.UseSqlite(connectionString));
builder.Services.AddSingleton<PlacementMatcher>();
builder.Services.AddSingleton<SupportQueue>();
var photoRoot = Path.Combine(Path.GetDirectoryName(Path.GetFullPath(sqliteSettings.DataSource))!, "photos");
builder.Services.AddSingleton(services => new PhotoStorage(photoRoot, services.GetRequiredService<ILogger<PhotoStorage>>()));
builder.Services
    .AddIdentityCore<AppUser>(options =>
    {
        options.User.RequireUniqueEmail = true;
        options.Password.RequiredLength = 8;
        options.Password.RequireDigit = true;
        options.Password.RequireLowercase = true;
        options.Password.RequireUppercase = true;
        options.Password.RequireNonAlphanumeric = false;
        options.Lockout.MaxFailedAccessAttempts = 5;
        options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(10);
    })
    .AddRoles<IdentityRole>()
    .AddEntityFrameworkStores<AppDbContext>()
    .AddSignInManager();
builder.Services.RemoveAll<IUserValidator<AppUser>>();
builder.Services.AddScoped<IUserValidator<AppUser>, PhoneAwareUserValidator>();
builder.Services.AddSingleton<PhoneVerification>();
builder.Services.AddHttpClient("phone-sms", client => client.Timeout = TimeSpan.FromSeconds(8))
    .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = 429;
    options.OnRejected = async (context, ct) => await context.HttpContext.Response.WriteAsJsonAsync(
        new { code = "rate_limited", message = "Слишком много попыток. Повторите позже." }, ct);
    options.AddPolicy("support-guest", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "local", _ => new FixedWindowRateLimiterOptions
        { PermitLimit = 60, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
    options.AddPolicy("support-create", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "local", _ => new FixedWindowRateLimiterOptions
        { PermitLimit = 5, Window = TimeSpan.FromMinutes(10), QueueLimit = 0 }));
    options.AddPolicy("phone", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "local", _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 30, Window = TimeSpan.FromMinutes(15), QueueLimit = 0
        }));
});

builder.Services.AddAuthentication(IdentityConstants.ApplicationScheme)
    .AddIdentityCookies();
builder.Services.ConfigureApplicationCookie(options =>
{
    options.Cookie.Name = "adbridge.auth";
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = SameSiteMode.Strict;
    options.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
    options.ExpireTimeSpan = TimeSpan.FromDays(14);
    options.SlidingExpiration = true;
    options.Events.OnRedirectToLogin = context =>
    {
        context.Response.StatusCode = StatusCodes.Status401Unauthorized;
        return Task.CompletedTask;
    };
    options.Events.OnRedirectToAccessDenied = context =>
    {
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        return Task.CompletedTask;
    };
});
builder.Services.AddAuthorization();
builder.Services.AddAntiforgery(options =>
{
    options.HeaderName = "X-CSRF-TOKEN";
    options.Cookie.Name = "adbridge.csrf";
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = SameSiteMode.Strict;
    options.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
});
builder.Services.AddCors(options =>
{
    options.AddPolicy("Frontend", policy => policy
        .WithOrigins("http://localhost:5173", "http://127.0.0.1:5173")
        .AllowAnyHeader()
        .AllowAnyMethod()
        .AllowCredentials());
});

await using var app = builder.Build();

await using (var scope = app.Services.CreateAsyncScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    // Применяем только имеющиеся миграции EF Core к существующей базе.
    await db.Database.MigrateAsync();

    var roleManager = scope.ServiceProvider.GetRequiredService<RoleManager<IdentityRole>>();
    foreach (var role in new[] { "User", "Admin" })
    {
        if (!await roleManager.RoleExistsAsync(role))
        {
            var created = await roleManager.CreateAsync(new IdentityRole(role));
            if (!created.Succeeded)
            {
                throw new InvalidOperationException($"Could not create the {role} role: {string.Join("; ", created.Errors.Select(error => error.Description))}");
            }
        }
    }

    if (seedDemo)
    {
        try
        {
            await DemoSeed.RunAsync(scope.ServiceProvider);
        }
        catch (Exception error)
        {
            Console.Error.WriteLine(error is InvalidOperationException ? error.Message : "Не удалось подготовить демо-данные.");
            Environment.ExitCode = 1;
        }
        return;
    }

    await AdminSeed.SeedConfiguredAdminAsync(
        builder.Configuration,
        scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>());
}

app.UseCors("Frontend");
app.UseAuthentication();
app.UseAccountRestrictions();
app.UseAuthorization();
app.UseRateLimiter();

app.MapGet("/api/health", () => Results.Ok(new
{
    status = "ok",
    service = "ADBridge.Api",
    timestamp = DateTimeOffset.UtcNow
}));

app.MapAuthenticationEndpoints();

// Все административные маршруты требуют роль Admin.
var admin = app.MapGroup("/api/admin").AddEndpointFilter(ApiErrorCatalog.WithCodes).RequireAuthorization(policy => policy.RequireRole("Admin"));
admin.MapGet("/health", () => Results.Ok(new { status = "ok", role = "Admin" }));
admin.MapModerationReads();
admin.MapAdminSupportReads();
var adminWrites = admin.MapGroup("").AddEndpointFilter(AuthSecurity.ValidateCsrfAsync);
adminWrites.MapModerationWrites();
adminWrites.MapAdminSupportWrites();

var guestSupport = app.MapGroup("/api/support/guest").AddEndpointFilter(ApiErrorCatalog.WithCodes).RequireRateLimiting("support-guest");
guestSupport.MapGuestSupportReads();
guestSupport.MapGroup("").AddEndpointFilter(AuthSecurity.ValidateCsrfAsync).MapGuestSupportWrites();

// Обычные рабочие маршруты требуют входа, изменяющие запросы проходят CSRF-фильтр.
var workspace = app.MapGroup("/api").AddEndpointFilter(ApiErrorCatalog.WithCodes).RequireAuthorization();
workspace.MapWorkspaceReads();
workspace.MapReportReads();
workspace.MapUserSupportReads();
var writes = workspace.MapGroup("").AddEndpointFilter(AuthSecurity.ValidateCsrfAsync);
writes.MapWorkspaceWrites();
writes.MapReportWrites();
writes.MapUserSupportWrites();

app.Run();
