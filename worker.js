export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return Response.json({
        status: "online",
        service: "smart-resale-ai",
        autoTrade: false,
      });
    }

    if (url.pathname === "/api/test-db") {
      if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
        return Response.json(
          {
            database: "error",
            message: "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY",
            hasUrl: Boolean(env.SUPABASE_URL),
            hasServiceKey: Boolean(env.SUPABASE_SERVICE_ROLE_KEY),
          },
          { status: 500 }
        );
      }

      const baseUrl = String(env.SUPABASE_URL).trim().replace(/\/+$/, "");
      const endpoint = `${baseUrl}/rest/v1/opportunities?select=id&limit=1`;

      try {
        const res = await fetch(endpoint, {
          headers: {
            apikey: env.SUPABASE_SERVICE_ROLE_KEY,
            Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          },
        });

        const bodyText = await res.text();
        if (!res.ok) {
          return Response.json(
            { database: "error", status: res.status, message: bodyText },
            { status: 502 }
          );
        }

        return Response.json({
          database: "connected",
          sampleCount: JSON.parse(bodyText).length,
        });
      } catch (err) {
        return Response.json(
          {
            database: "error",
            message: err instanceof Error ? err.message : String(err),
          },
          { status: 500 }
        );
      }
    }

    if (url.pathname === "/api/run-scan") {
      const result = await runPeriodicScan(env);
      return Response.json(result);
    }

    return new Response("Not Found", { status: 404 });
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(runPeriodicScan(env));
  },
};

async function runPeriodicScan(env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return { ok: false, reason: "Missing Supabase credentials in env" };
  }

  return {
    ok: true,
    checkedAt: new Date().toISOString(),
    markets: ["TR", "IQ"],
    autoTrade: false,
    note: "Ready for real market feeds & net profit calculation",
  };
}
