using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace NextageClass.Api.Tests;

public sealed class SecurityHeadersTests
{
    private const string UnavailableConnection = "Host=127.0.0.1;Port=1;Database=private_database;Username=private_user;Password=private_password;Timeout=1";
    private const string ExpectedCsp =
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://test-project.supabase.co; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'";

    [Fact]
    public async Task HealthEndpointEmitsSecurityHeaders()
    {
        await using var application = new TestApplication();
        using var client = application.CreateClient();
        using var response = await client.GetAsync("/api/health/live");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        AssertSecurityHeaders(response);
    }

    [Fact]
    public async Task UnauthorizedSessionEndpointEmitsSecurityHeaders()
    {
        await using var application = new TestApplication();
        using var client = application.CreateClient();
        using var response = await client.GetAsync("/api/session");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        AssertSecurityHeaders(response);
    }

    [Fact]
    public async Task SpaFallbackAndStaticFilesEmitSecurityHeaders()
    {
        var webRoot = Path.Combine(Path.GetTempPath(), "nextage-sec-headers-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(webRoot);
        try
        {
            await File.WriteAllTextAsync(Path.Combine(webRoot, "index.html"), "<!doctype html><div id=\"root\"></div>");
            await File.WriteAllTextAsync(Path.Combine(webRoot, "app.js"), "console.log('ok');");

            await using var application = new TestApplication(webRoot: webRoot, supabaseUrl: "https://test-project.supabase.co/");
            using var client = application.CreateClient();

            using var rootResponse = await client.GetAsync("/");
            Assert.Equal(HttpStatusCode.OK, rootResponse.StatusCode);
            AssertSecurityHeaders(rootResponse);

            using var routeResponse = await client.GetAsync("/acesso");
            Assert.Equal(HttpStatusCode.OK, routeResponse.StatusCode);
            AssertSecurityHeaders(routeResponse);

            using var staticResponse = await client.GetAsync("/app.js");
            Assert.Equal(HttpStatusCode.OK, staticResponse.StatusCode);
            AssertSecurityHeaders(staticResponse);
        }
        finally
        {
            if (Directory.Exists(webRoot))
                Directory.Delete(webRoot, recursive: true);
        }
    }

    internal static void AssertSecurityHeaders(HttpResponseMessage response)
    {
        Assert.True(response.Headers.CacheControl?.NoStore);
        Assert.Equal("nosniff", Assert.Single(response.Headers.GetValues("X-Content-Type-Options")));
        Assert.Equal("DENY", Assert.Single(response.Headers.GetValues("X-Frame-Options")));
        Assert.Equal("no-referrer", Assert.Single(response.Headers.GetValues("Referrer-Policy")));
        Assert.Equal("camera=(), microphone=(), geolocation=()", Assert.Single(response.Headers.GetValues("Permissions-Policy")));
        Assert.Equal(ExpectedCsp, Assert.Single(response.Headers.GetValues("Content-Security-Policy")));
    }

    private sealed class TestApplication(string? webRoot = null, string supabaseUrl = "https://test-project.supabase.co")
        : WebApplicationFactory<Program>
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Testing")
                .UseSetting("Supabase:Url", supabaseUrl)
                .UseSetting("ConnectionStrings:NextageClass", UnavailableConnection);
            if (webRoot is not null)
                builder.UseWebRoot(webRoot);
        }
    }
}

[Collection("ApiDatabase")]
public sealed class SecurityHeadersApiFailureTests(AccessDatabase database)
{
    [Fact]
    public async Task ApiFailureBadRequestEmitsSecurityHeaders()
    {
        var teacherId = await database.AddTeacherAsync();
        await using var application = new AccountAccessTests.AccessApplication(database.Connection);
        using var client = application.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", application.Token(teacherId.ToString()));

        using var response = await client.PostAsJsonAsync("/api/students", new
        {
            name = "",
            level = "A1",
            startDate = "2026-10-25"
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        SecurityHeadersTests.AssertSecurityHeaders(response);
    }
}
