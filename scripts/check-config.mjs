if (process.env.REQUIRE_BACKEND === 'true' && (!process.env.VITE_SUPABASE_URL || !process.env.VITE_SUPABASE_PUBLISHABLE_KEY)) {
  throw new Error('Deployment requires both public Supabase configuration variables.');
}
