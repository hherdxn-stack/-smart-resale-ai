
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return Response.json({
        app: "Smart Resale AI",
        status: "online"
      });
    }

    if (url.pathname === "/api/test-db") {
      try {
        const response = await fetch(
          `${env.SUPABASE_URL}/rest/v1/opportunities?select=id&limit=1`,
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
