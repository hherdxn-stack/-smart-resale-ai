
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Health check
    if (url.pathname === "/api/health") {
      return Response.json({
        app: "Smart Resale AI",
        status: "online",
        database: "Cloudflare D1"
      });
    }

    // D1 database test
    if (url.pathname === "/api/test-db") {
      try {
        const result = await env.DB.prepare(
          "SELECT COUNT(*) AS total FROM opportunities"
        ).first();

        return Response.json({
          database: "connected",
          table: "opportunities",
          total: result.total
        });
      } catch (error) {
        return Response.json({
          database: "error",
          message: error.message
        }, { status: 500 });
      }
    }

    // Create database table
    if (url.pathname === "/api/setup-db") {
      try {
        await env.DB.prepare(`
          CREATE TABLE IF NOT EXISTS opportunities (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            product_name TEXT NOT NULL,
            category TEXT,
            country TEXT NOT NULL,
            source_name TEXT NOT NULL,
            source_url TEXT,
            currency TEXT NOT NULL,
            buy_price REAL NOT NULL,
            expected_sell_price REAL,
            estimated_costs REAL DEFAULT 0,
            estimated_profit REAL,
            confidence_score INTEGER DEFAULT 0,
            status TEXT DEFAULT 'pending',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
          )
        `).run();

        return Response.json({
          setup: "success",
          table: "opportunities"
        });
      } catch (error) {
        return Response.json({
          setup: "error",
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
