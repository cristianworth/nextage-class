namespace NextageClass.Api.Infrastructure;

public static class SecurityHeaders
{
    public const string ContentTypeOptions = "nosniff";
    public const string FrameOptions = "DENY";
    public const string ReferrerPolicy = "no-referrer";
    public const string PermissionsPolicy = "camera=(), microphone=(), geolocation=()";

    public static string BuildContentSecurityPolicy(string? supabaseUrl)
    {
        if (!Uri.TryCreate(supabaseUrl, UriKind.Absolute, out var project) || project.Scheme != Uri.UriSchemeHttps)
            throw new InvalidOperationException("Configure Supabase__Url com a URL HTTPS do projeto.");

        var supabaseOrigin = project.GetLeftPart(UriPartial.Authority);
        return $"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self' {supabaseOrigin}; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'";
    }

    public static void Apply(IHeaderDictionary headers, string contentSecurityPolicy)
    {
        headers.CacheControl = "no-store";
        headers.XContentTypeOptions = ContentTypeOptions;
        headers.XFrameOptions = FrameOptions;
        headers["Referrer-Policy"] = ReferrerPolicy;
        headers["Permissions-Policy"] = PermissionsPolicy;
        headers.ContentSecurityPolicy = contentSecurityPolicy;
    }
}
