
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return Response.json({
        app: "Smart Resale AI",
        status: "online"
      });
    }

    return env.ASSETS.fetch(request);
  },

  async scheduled(controller, env, ctx) {
    console.log("Smart Resale AI scheduled scan started");
    // سيتم إضافة محرك البحث الحقيقي في الخطوة التالية.
  }
};
