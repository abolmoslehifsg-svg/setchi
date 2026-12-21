"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseEnvConfigured } from "./configured";

let client: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return supabaseEnvConfigured();
}

export function getSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (client) return client;
  client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
  );
  return client;
}
