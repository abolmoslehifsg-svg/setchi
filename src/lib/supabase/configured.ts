/** Server-safe (no "use client") configuration check; `isSupabaseConfigured` in ./client delegates to this. */
export function supabaseEnvConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  return Boolean(url && key && !url.includes("YOUR_PROJECT") && key !== "your_anon_key");
}
