
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Health check
    if (url.pathname === "/api/health") {
      return Response.json({
        app: "Smart Resale AI",
        status: "online"
      });
    }

    // Environment check
    if (url.pathname === "/api/debug-env") {
      return Response.json({
        hasSupabaseUrl: Boolean(env.SUPABASE_URL),
        hasSupabaseKey: Boolean(env.SUPABASE_SERVICE_ROLE_KEY),
        urlType: typeof env.SUPABASE_URL
      });
    }

    // Database connection test
    if (url.pathname === "/api/test-db") {
      if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
        return Response.json({
          database: "error",
          hasSupabaseUrl: Boolean(env.SUPABASE_URL),
          hasSupabaseKey: Boolean(env.SUPABASE_SERVICE_ROLE_KEY)
        }, { status: 500 });
      }

      try {
        const supabaseUrl = env.SUPABASE_URL.replace(/\/+$/, "");

        const response = await fetch(
          `${supabaseUrl}/rest/v1/opportunities?select=id&limit=1`,
          {
            headers: {
              apikey: env.SUPABASE_SERVICE_ROLE_KEY,
              Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`
            }
          }
        );

        return Response.json({
          database: response.ok ? "connected" : "error",
          status: response.status
        });

      } catch (error) {
        return Response.json({
          database: "error",
          message: error.message
        }, { status: 500 });
      }
    }

    return env.ASSETS.fetch(request);
  },

  async scheduled(controller, env, ctx) {
    console.log("Smart Resale AI scheduled scan started");
  }
};
