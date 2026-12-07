if (url.pathname === "/api/debug-env") {
  return Response.json({
    hasSupabaseUrl: Boolean(env.SUPABASE_URL),
    hasSupabaseKey: Boolean(env.SUPABASE_SERVICE_ROLE_KEY),
    urlType: typeof env.SUPABASE_URL
  });
}
