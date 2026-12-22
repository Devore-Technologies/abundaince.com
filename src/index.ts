export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.hostname === "www.abundaince.com") {
      url.hostname = "abundaince.com";
      return Response.redirect(url.toString(), 301);
    }
    try {
      console.log(JSON.stringify({ message: "incoming request", method: request.method, path: url.pathname }));
      const asset = await env.ASSETS.fetch(request);
      if (asset.status === 404) {
        console.warn(JSON.stringify({ message: "not found", path: url.pathname, status: 404 }));
      } else if (asset.status >= 500) {
        console.error(JSON.stringify({ message: "asset request failed", path: url.pathname, status: asset.status }));
      }
      const headers = new Headers(asset.headers);
      headers.set("X-Content-Type-Options", "nosniff");
      headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
      headers.set("X-Frame-Options", "DENY");
      headers.set(
        "Content-Security-Policy",
        "default-src 'none'; style-src 'self'; img-src 'self'; script-src 'self' https://static.cloudflareinsights.com; connect-src 'self' https://cloudflareinsights.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      );
      if (/^\/data\/board\.[a-f0-9]+\.json$/.test(url.pathname)) {
        headers.set("Cache-Control", "public, max-age=31536000, immutable");
      }
      return new Response(asset.body, { status: asset.status, statusText: asset.statusText, headers });
    } catch (error) {
      console.error(
        JSON.stringify({
          message: "request failed",
          path: url.pathname,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      return new Response("The tracker could not serve this page.", {
        status: 500,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }
  },
} satisfies ExportedHandler<Env>;
