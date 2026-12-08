"use client";

import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import type { Profile } from "./types";

export async function signUp(email: string, password: string, displayName?: string) {
  const sb = getSupabase();
  if (!sb) throw new Error("Supabase پیکربندی نشده است");
  const { data, error } = await sb.auth.signUp({
    email,
    password,
    options: { data: { display_name: displayName || "" } },
  });
  if (error) throw error;
  return data;
}

export async function signIn(email: string, password: string) {
  const sb = getSupabase();
  if (!sb) throw new Error("Supabase پیکربندی نشده است");
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signOut() {
  const sb = getSupabase();
  if (!sb) return;
  await sb.auth.signOut();
}

export async function getSessionUser() {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getUser();
  return data.user;
}

export async function getProfile(): Promise<Profile | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const user = await getSessionUser();
  if (!user) return null;
  const { data, error } = await sb.from("profiles").select("*").eq("id", user.id).maybeSingle();
  if (error) throw error;
  return data as Profile | null;
}

export function marketplaceReady() {
  return isSupabaseConfigured();
}
