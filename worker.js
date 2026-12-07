
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // 1. Health check
    if (url.pathname === "/api/health") {
      return Response.json({
        app: "Smart Resale AI",
        status: "online",
        database: "Cloudflare D1"
      });
    }

    // 2. Database test
    if (url.pathname === "/api/test-db") {
      try {
        const opportunities = await env.DB.prepare(
          "SELECT COUNT(*) AS total FROM market_opportunities"
        ).first();

        const categories = await env.DB.prepare(
          "SELECT COUNT(*) AS total FROM product_categories"
        ).first();

        const sources = await env.DB.prepare(
          "SELECT COUNT(*) AS total FROM market_sources"
        ).first();

        return Response.json({
          database: "connected",
          market_opportunities: opportunities.total,
          product_categories: categories.total,
          market_sources: sources.total
        });
      } catch (error) {
        return Response.json({
          database: "error",
          message: error.message
        }, { status: 500 });
      }
    }

    // 3. List market sources
    if (url.pathname === "/api/sources" && request.method === "GET") {
      try {
        const result = await env.DB.prepare(`
          SELECT * FROM market_sources
          ORDER BY country, id
        `).all();

        return Response.json({
          success: true,
          total: result.results.length,
          sources: result.results
        });
      } catch (error) {
        return Response.json({
          success: false,
          message: error.message
        }, { status: 500 });
      }
    }

    // 4. List product categories
    if (url.pathname === "/api/categories" && request.method === "GET") {
      try {
        const result = await env.DB.prepare(`
          SELECT * FROM product_categories
          ORDER BY category_name, subcategory_name
        `).all();

        return Response.json({
          success: true,
          total: result.results.length,
          categories: result.results
        });
      } catch (error) {
        return Response.json({
          success: false,
          message: error.message
        }, { status: 500 });
      }
    }

    // 5. Save a new opportunity
    if (
      url.pathname === "/api/opportunities" &&
      request.method === "POST"
    ) {
      try {
        const data = await request.json();

        const required = [
          "product_name",
          "market_mode",
          "buy_country",
          "sell_country",
          "source_name",
          "currency",
          "buy_price"
        ];

        for (const field of required) {
          if (
            data[field] === undefined ||
            data[field] === null ||
            data[field] === ""
          ) {
            return Response.json({
              error: "Missing required field",
              field
            }, { status: 400 });
          }
        }

        if (!["iraq", "turkey", "comparison"].includes(data.market_mode)) {
          return Response.json({
            error: "Invalid market_mode"
          }, { status: 400 });
        }

        const buyPrice = Number(data.buy_price);

        const sellPrice =
          data.expected_sell_price == null
            ? null
            : Number(data.expected_sell_price);

        const costs = Number(data.estimated_costs ?? 0);

        if (
          !Number.isFinite(buyPrice) ||
          buyPrice < 0 ||
          !Number.isFinite(costs) ||
          costs < 0 ||
          (
            sellPrice !== null &&
            (!Number.isFinite(sellPrice) || sellPrice < 0)
          )
        ) {
          return Response.json({
            error: "Invalid price or costs"
          }, { status: 400 });
        }

        const profit =
          sellPrice === null
            ? null
            : sellPrice - buyPrice - costs;

        const result = await env.DB.prepare(`
          INSERT INTO market_opportunities (
            product_name,
            category,
            subcategory,
            market_mode,
            buy_country,
            sell_country,
            city,
            source_name,
            source_url,
            currency,
            buy_price,
            expected_sell_price,
            estimated_costs,
            estimated_profit,
            confidence_score,
            risk_score,
            status
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(
          data.product_name,
          data.category ?? null,
          data.subcategory ?? null,
          data.market_mode,
          data.buy_country,
          data.sell_country,
          data.city ?? null,
          data.source_name,
          data.source_url ?? null,
          data.currency,
          buyPrice,
          sellPrice,
          costs,
          profit,
          data.confidence_score ?? 0,
          data.risk_score ?? 0,
          "pending"
        ).run();

        return Response.json({
          success: true,
          message: "Opportunity saved",
          id: result.meta.last_row_id,
          estimated_profit: profit
        }, { status: 201 });

      } catch (error) {
        return Response.json({
          error: "Could not save opportunity",
          message: error.message
        }, { status: 500 });
      }
    }

    // 6. List saved opportunities
    if (
      url.pathname === "/api/opportunities" &&
      request.method === "GET"
    ) {
      try {
        const result = await env.DB.prepare(`
          SELECT * FROM market_opportunities
          ORDER BY created_at DESC
          LIMIT 100
        `).all();

        return Response.json({
          success: true,
          total: result.results.length,
          opportunities: result.results
        });
      } catch (error) {
        return Response.json({
          error: error.message
        }, { status: 500 });
      }
    }

    // 7. Existing database setup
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

    // 8. Serve website
    return env.ASSETS.fetch(request);
  },

  // 9. Scheduled task
  async scheduled(controller, env, ctx) {
    console.log("Smart Resale AI scheduled scan started");
  }
};
