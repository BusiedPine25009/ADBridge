// Проверки действующей сессии, ограничения аккаунта, административной роли и CSRF.
using ADBridge.Api.Data;
using ADBridge.Api.Workspace;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;

namespace ADBridge.Api.Authentication;

internal static class AuthSecurity
{
    // Проверяем ограничения по базе при каждом защищённом запросе, включая уже открытую сессию.
    public static void UseAccountRestrictions(this WebApplication app)
    {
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
    }

    // Изменяющий запрос обязан содержать действительный защитный токен.
    public static async ValueTask<object?> ValidateCsrfAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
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
}
