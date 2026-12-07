
function parseCSV(input) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < input.length; i++) {
    const char = input[i];

    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") {
      field += char;
    }
  }

  row.push(field);
  if (row.some(value => value.trim() !== "")) {
    rows.push(row);
  }

  return rows;
}

const importPage = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Smart Resale AI - CSV Import</title>
<style>
body{font-family:Arial;background:#f4f4f4;padding:20px}
main{max-width:550px;margin:30px auto;background:white;padding:24px;border-radius:14px}
h2{margin-top:0}
label{display:block;margin:18px 0 8px}
input,select,button{width:100%;padding:13px;box-sizing:border-box}
button{background:#222;color:white;border:0;border-radius:8px;margin-top:20px}
#result{white-space:pre-wrap;direction:ltr;margin-top:20px}
</style>
</head>
<body>
<main>
<h2>Smart Resale AI</h2>
<p>استيراد عروض المنتجات من ملف CSV</p>
<form id="uploadForm">
<label>السوق</label>
<select name="country">
<option value="iraq">العراق</option>
<option value="turkey">تركيا</option>
</select>
<label>ملف CSV</label>
<input type="file" name="file" accept=".csv,text/csv" required>
<button type="submit">رفع واستيراد البيانات</button>
</form>
<div id="result"></div>
</main>
<script>
document.getElementById("uploadForm").addEventListener("submit",async function(e){
  e.preventDefault();
  const result=document.getElementById("result");
  result.textContent="جاري الاستيراد...";
  try{
    const response=await fetch("/api/import-csv",{
      method:"POST",
      body:new FormData(this)
    });
    const data=await response.json();
    result.textContent=JSON.stringify(data,null,2);
  }catch(error){
    result.textContent=error.message;
  }
});
</script>
</body>
</html>`;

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

    // 2. CSV upload page
    if (url.pathname === "/import" && request.method === "GET") {
      return new Response(importPage, {
        headers: { "Content-Type": "text/html; charset=UTF-8" }
      });
    }

    // 3. Import CSV data
    if (
      url.pathname === "/api/import-csv" &&
      request.method === "POST"
    ) {
      try {
        const form = await request.formData();
        const file = form.get("file");
        const country = form.get("country");

        if (!file || typeof file.text !== "function") {
          return Response.json({
            error: "CSV file is required"
          }, { status: 400 });
        }

        if (!["iraq", "turkey"].includes(country)) {
          return Response.json({
            error: "Invalid country"
          }, { status: 400 });
        }

        if (file.size > 1024 * 1024) {
          return Response.json({
            error: "File must be smaller than 1 MB"
          }, { status: 400 });
        }

        const content = (await file.text()).replace(/^\uFEFF/, "");
        const rows = parseCSV(content);

        if (rows.length < 2) {
          return Response.json({
            error: "CSV has no product rows"
          }, { status: 400 });
        }

        if (rows.length > 501) {
          return Response.json({
            error: "Maximum 500 product rows per upload"
          }, { status: 400 });
        }

        const headers = rows[0].map(h =>
          h.trim().toLowerCase()
        );

        const required = [
          "product_name",
          "source_name",
          "currency",
          "buy_price"
        ];

        for (const name of required) {
          if (!headers.includes(name)) {
            return Response.json({
              error: "Missing CSV column",
              column: name
            }, { status: 400 });
          }
        }

        const getValue = (row, name) => {
          const index = headers.indexOf(name);
          return index === -1 ? "" : (row[index] ?? "").trim();
        };

        const statements = [];
        const errors = [];

        for (let i = 1; i < rows.length; i++) {
          const row = rows[i];

          if (!row.some(value => value.trim() !== "")) {
            continue;
          }

          const productName = getValue(row, "product_name");
          const sourceName = getValue(row, "source_name");
          const currency = getValue(row, "currency");
          const buyPrice = Number(getValue(row, "buy_price"));

          const sellText = getValue(row, "expected_sell_price");
          const costsText = getValue(row, "estimated_costs");

          const sellPrice =
            sellText === "" ? null : Number(sellText);

          const costs =
            costsText === "" ? 0 : Number(costsText);

          if (
            !productName ||
            !sourceName ||
            !currency ||
            !Number.isFinite(buyPrice) ||
            buyPrice < 0 ||
            !Number.isFinite(costs) ||
            costs < 0 ||
            (sellPrice !== null &&
              (!Number.isFinite(sellPrice) || sellPrice < 0))
          ) {
            errors.push({
              row: i + 1,
              error: "Invalid or missing product data"
            });
            continue;
          }

          const countryName =
            country === "iraq" ? "Iraq" : "Turkey";

          const profit =
            sellPrice === null
              ? null
              : sellPrice - buyPrice - costs;

          statements.push(
            env.DB.prepare(`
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
                status
              )
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).bind(
              productName,
              getValue(row, "category") || null,
              getValue(row, "subcategory") || null,
              country,
              countryName,
              countryName,
              getValue(row, "city") || null,
              sourceName,
              getValue(row, "source_url") || null,
              currency,
              buyPrice,
              sellPrice,
              costs,
              profit,
              "pending"
            )
          );
        }

        for (let i = 0; i < statements.length; i += 50) {
          await env.DB.batch(statements.slice(i, i + 50));
        }

        return Response.json({
          success: true,
          country,
          imported: statements.length,
          rejected: errors.length,
          errors
        });

      } catch (error) {
        return Response.json({
          success: false,
          message: error.message
        }, { status: 500 });
      }
    }

    // 4. Database test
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

    // 5. List market sources
    if (url.pathname === "/api/sources" && request.method === "GET") {
      try {
        const result = await env.DB.prepare(`
          SELECT * FROM market_sources ORDER BY country, id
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

    // 6. List categories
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

    // 7. Save opportunity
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
          (sellPrice !== null &&
            (!Number.isFinite(sellPrice) || sellPrice < 0))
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
            product_name, category, subcategory,
            market_mode, buy_country, sell_country,
            city, source_name, source_url, currency,
            buy_price, expected_sell_price,
            estimated_costs, estimated_profit,
            confidence_score, risk_score, status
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
          id: result.meta.last_row_id,
          estimated_profit: profit
        }, { status: 201 });

      } catch (error) {
        return Response.json({
          error: error.message
        }, { status: 500 });
      }
    }

    // 8. List opportunities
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

    // 9. Test market source connections
    if (
      url.pathname === "/api/test-sources" &&
      request.method === "GET"
    ) {
      try {
        const result = await env.DB.prepare(`
          SELECT id, source_name, country, source_url
          FROM market_sources
          WHERE source_url IS NOT NULL
          ORDER BY id
        `).all();

        const checks = [];

        for (const source of result.results) {
          const started = Date.now();

          try {
            const target = new URL(source.source_url);

            const allowedHosts = [
              "nogp.gov.iq",
              "api.turkiyeapi.dev"
            ];

            if (!allowedHosts.includes(target.hostname)) {
              throw new Error("Source domain not allowed");
            }

            if (target.protocol !== "https:") {
              throw new Error("HTTPS required");
            }

            const response = await fetch(target.toString(), {
              headers: { "Accept": "application/json" },
              signal: AbortSignal.timeout(10000)
            });

            const body = await response.text();

            let preview;

            try {
              const json = JSON.parse(body);
              preview = {
                keys: Object.keys(json).slice(0, 10),
                sample: Array.isArray(json.data)
                  ? json.data.slice(0, 2)
                  : json.data ?? json
              };
            } catch {
              preview = body.slice(0, 300);
            }

            await env.DB.prepare(`
              UPDATE market_sources
              SET last_checked = CURRENT_TIMESTAMP
              WHERE id = ?
            `).bind(source.id).run();

            checks.push({
              id: source.id,
              source: source.source_name,
              country: source.country,
              connected: response.ok,
              http_status: response.status,
              response_time_ms: Date.now() - started,
              preview
            });

          } catch (error) {
            await env.DB.prepare(`
              UPDATE market_sources
              SET last_checked = CURRENT_TIMESTAMP
              WHERE id = ?
            `).bind(source.id).run();

            checks.push({
              id: source.id,
              source: source.source_name,
              country: source.country,
              connected: false,
              error: error.message
            });
          }
        }

        return Response.json({
          success: true,
          tested: checks.length,
          checks
        });

      } catch (error) {
        return Response.json({
          success: false,
          error: error.message
        }, { status: 500 });
      }
    }

    // 10. OpenSooq search - Iraq and Turkey
    if (
      url.pathname === "/api/search-opensooq" &&
      request.method === "GET"
    ) {
      try {
        if (!env.API_SH_KEY) {
          return Response.json({
            success: false,
            error: "API_SH_KEY secret is missing"
          }, { status: 500 });
        }

        const country = url.searchParams.get("country") || "iq";
        const query = url.searchParams.get("query") || "";

        const page = Number(url.searchParams.get("page") || "1");

        if (!["iq", "tr"].includes(country)) {
          return Response.json({
            success: false,
            error: "Country must be iq or tr"
          }, { status: 400 });
        }

        if (!query.trim()) {
          return Response.json({
            success: false,
            error: "Search query is required"
          }, { status: 400 });
        }

        if (!Number.isInteger(page) || page < 1 || page > 100) {
          return Response.json({
            success: false,
            error: "Page must be between 1 and 100"
          }, { status: 400 });
        }

        const apiUrl = new URL(
          "https://api.api.sh/opensooq/v1/search"
        );

        apiUrl.searchParams.set("country", country);
        apiUrl.searchParams.set("query", query.trim());
        apiUrl.searchParams.set("lang", "ar");
        apiUrl.searchParams.set("page", String(page));

        const response = await fetch(apiUrl.toString(), {
          method: "GET",
          headers: {
            "x-api-key": env.API_SH_KEY,
            "Accept": "application/json"
          },
          signal: AbortSignal.timeout(30000)
        });

        const data = await response.json();

        if (!response.ok) {
          return Response.json({
            success: false,
            country,
            http_status: response.status,
            error: data.error || "OpenSooq API request failed"
          }, { status: response.status });
        }

        return Response.json({
          success: true,
          source: "API.SH OpenSooq",
          country,
          query,
          total: data.total ?? 0,
          count: data.count ?? (data.listings || []).length,
          page: data.page ?? page,
          next_page: data.next_page ?? null,
          credits_used: data.credits_used ?? null,
          listings: (data.listings || []).slice(0, 30)
        });

      } catch (error) {
        return Response.json({
          success: false,
          error: error.message
        }, { status: 500 });
      }
    }

    // 11. Existing setup endpoint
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
