using System.Security.Claims;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ADBridge.Api.Contracts;
using ADBridge.Api.Data;
using ADBridge.Api.Development;
using ADBridge.Api.Matching;
using ADBridge.Api.Workspace;
using ADBridge.Api.Support;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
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

    await SeedConfiguredAdminAsync(
        builder.Configuration,
        scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>());
}

app.UseCors("Frontend");
app.UseAuthentication();
app.Use(async (context, next) =>
{
    if (context.User.Identity?.IsAuthenticated == true &&
        (context.GetEndpoint()?.Metadata.GetMetadata<IAuthorizeData>() is not null ||
         context.Request.Path == "/api/auth/me"))
    {
        var users = context.RequestServices.GetRequiredService<UserManager<AppUser>>();
        var user = await users.GetUserAsync(context.User);
        if (user is null)
        {
            context.Response.StatusCode = 401;
            return;
        }
        if (ModerationAccess.Restricted(user, DateTime.UtcNow))
        {
            await ModerationAccess.Denied(user).ExecuteAsync(context);
            return;
        }
        if (context.Request.Path.StartsWithSegments("/api/admin") && !await users.IsInRoleAsync(user, "Admin"))
        {
            context.Response.StatusCode = 403;
            return;
        }
    }
    await next(context);
});
app.UseAuthorization();
app.UseRateLimiter();

app.MapGet("/api/health", () => Results.Ok(new
{
    status = "ok",
    service = "ADBridge.Api",
    timestamp = DateTimeOffset.UtcNow
}));

app.MapGet("/api/auth/csrf", (HttpContext context, IAntiforgery antiforgery) =>
{
    var tokens = antiforgery.GetAndStoreTokens(context);
    return Results.Ok(new { token = tokens.RequestToken });
});

app.MapGet("/api/auth/me", async (HttpContext context, UserManager<AppUser> users) =>
{
    var user = await users.GetUserAsync(context.User);
    if (user is null)
    {
        return Results.Ok(new CurrentUserResponse(false, null));
    }

    return Results.Ok(new CurrentUserResponse(true, await ToResponseAsync(user, users)));
});

var auth = app.MapGroup("/api/auth").AddEndpointFilter(ApiErrorCatalog.WithCodes).AddEndpointFilter(ValidateCsrfAsync);
auth.MapPhone();
auth.MapPost("/register", async (RegisterRequest request, UserManager<AppUser> users, SignInManager<AppUser> signIn) =>
{
    var name = request.Name?.Trim() ?? string.Empty;
    var email = request.Email?.Trim() ?? string.Empty;
    if (name.Length is < 2 or > 80 || email.Length is < 3 or > 254 || string.IsNullOrWhiteSpace(request.Password))
    {
        return Results.ValidationProblem(new Dictionary<string, string[]>
        {
            ["request"] = ["Проверьте имя, email и пароль."]
        });
    }

    if (await users.FindByEmailAsync(email) is not null)
    {
        return Results.Conflict(new { message = "Аккаунт с таким email уже существует." });
    }

    var user = new AppUser { Name = name, Email = email, UserName = email, EmailConfirmed = true };
    var created = await users.CreateAsync(user, request.Password);
    if (!created.Succeeded)
    {
        return Results.ValidationProblem(ToErrors(created.Errors));
    }

    var roleResult = await users.AddToRoleAsync(user, "User");
    if (!roleResult.Succeeded)
    {
        await users.DeleteAsync(user);
        return Results.Problem("Не удалось назначить роль аккаунту.", statusCode: StatusCodes.Status500InternalServerError);
    }

    await signIn.SignInAsync(user, isPersistent: true);
    return Results.Ok(new CurrentUserResponse(true, await ToResponseAsync(user, users)));
});

auth.MapPost("/login", async (LoginRequest request, UserManager<AppUser> users, SignInManager<AppUser> signIn) =>
{
    var email = request.Email?.Trim() ?? string.Empty;
    var user = await users.FindByEmailAsync(email);
    if (user is null || !(await signIn.PasswordSignInAsync(user, request.Password ?? string.Empty,
        isPersistent: true, lockoutOnFailure: true)).Succeeded)
    {
        return Results.Json(new { message = "Неверный email или пароль." }, statusCode: StatusCodes.Status401Unauthorized);
    }

    if (ModerationAccess.Restricted(user, DateTime.UtcNow))
    {
        await signIn.SignOutAsync();
        return ModerationAccess.Denied(user);
    }
    return Results.Ok(new CurrentUserResponse(true, await ToResponseAsync(user, users)));
});

auth.MapPost("/logout", async (SignInManager<AppUser> signIn) =>
{
    await signIn.SignOutAsync();
    return Results.NoContent();
});

var admin = app.MapGroup("/api/admin").AddEndpointFilter(ApiErrorCatalog.WithCodes).RequireAuthorization(policy => policy.RequireRole("Admin"));
admin.MapGet("/health", () => Results.Ok(new { status = "ok", role = "Admin" }));
admin.MapModerationReads();
admin.MapAdminSupportReads();
var adminWrites = admin.MapGroup("").AddEndpointFilter(ValidateCsrfAsync);
adminWrites.MapModerationWrites();
adminWrites.MapAdminSupportWrites();

var guestSupport = app.MapGroup("/api/support/guest").AddEndpointFilter(ApiErrorCatalog.WithCodes).RequireRateLimiting("support-guest");
guestSupport.MapGuestSupportReads();
guestSupport.MapGroup("").AddEndpointFilter(ValidateCsrfAsync).MapGuestSupportWrites();

var workspace = app.MapGroup("/api").AddEndpointFilter(ApiErrorCatalog.WithCodes).RequireAuthorization();
workspace.MapWorkspaceReads();
workspace.MapReportReads();
workspace.MapUserSupportReads();
var writes = workspace.MapGroup("").AddEndpointFilter(ValidateCsrfAsync);
writes.MapWorkspaceWrites();
writes.MapReportWrites();
writes.MapUserSupportWrites();

app.Run();

static async Task<UserResponse> ToResponseAsync(AppUser user, UserManager<AppUser> users)
{
    return new UserResponse(user.Name, user.Email ?? string.Empty, await users.IsInRoleAsync(user, "Admin"), user.AvatarId);
}

static Dictionary<string, string[]> ToErrors(IEnumerable<IdentityError> errors)
{
    return errors.GroupBy(error => error.Code)
        .ToDictionary(group => group.Key, group => group.Select(error => error.Description).ToArray());
}

static async ValueTask<object?> ValidateCsrfAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
{
    if (HttpMethods.IsGet(context.HttpContext.Request.Method)) return await next(context);
    var antiforgery = context.HttpContext.RequestServices.GetRequiredService<IAntiforgery>();
    try
    {
        await antiforgery.ValidateRequestAsync(context.HttpContext);
    }
    catch (AntiforgeryValidationException)
    {
        return Results.BadRequest(new { code = "csrf_invalid", message = "CSRF-токен недействителен. Обновите страницу и повторите запрос." });
    }

    return await next(context);
}

static async Task SeedConfiguredAdminAsync(IConfiguration configuration, UserManager<AppUser> users)
{
    var email = configuration["Admin:Email"]?.Trim();
    var password = configuration["Admin:Password"];
    if (string.IsNullOrWhiteSpace(email) && string.IsNullOrWhiteSpace(password))
    {
        return;
    }

    if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(password))
    {
        throw new InvalidOperationException("Set both Admin:Email and Admin:Password to bootstrap the local administrator.");
    }

    var admin = await users.FindByEmailAsync(email);
    if (admin is null)
    {
        admin = new AppUser
        {
            Name = configuration["Admin:Name"]?.Trim() is { Length: > 0 } name ? name : "Администратор",
            Email = email,
            UserName = email,
            EmailConfirmed = true
        };
        var created = await users.CreateAsync(admin, password);
        if (!created.Succeeded)
        {
            throw new InvalidOperationException($"Could not create configured admin: {string.Join("; ", created.Errors.Select(error => error.Description))}");
        }
    }

    if (!await users.IsInRoleAsync(admin, "Admin"))
    {
        var added = await users.AddToRoleAsync(admin, "Admin");
        if (!added.Succeeded)
        {
            throw new InvalidOperationException($"Could not assign the Admin role: {string.Join("; ", added.Errors.Select(error => error.Description))}");
        }
    }
}
