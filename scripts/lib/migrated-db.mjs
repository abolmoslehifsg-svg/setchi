// Builds a clean PGlite database exactly the way the SQL test-suites do: Supabase-style roles, a fake auth.uid(), a FAKE storage schema,
// then supabase/schema.sql, rls.sql, commerce.sql and EVERY migration in filename order (".applied-live" markers are not replayable).
// PGlite is Postgres in WASM, not a Supabase project.
import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

export const supabaseDir = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "supabase");
export const migrationFiles = () => readdirSync(resolve(supabaseDir, "migrations")).filter((f) => f.endsWith(".sql") && !f.includes(".applied-live.")).sort();
const sql = (f) => readFileSync(resolve(supabaseDir, f), "utf8");

export async function buildCleanDb() {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid);
    alter table storage.objects enable row level security;
    grant usage on schema public to anon, authenticated; grant usage on schema storage to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on sequences to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    grant select, insert, update, delete on all tables in schema storage to anon, authenticated;`);
  await db.exec(sql("schema.sql").replace(/create extension if not exists "pgcrypto";/, ""));
  await db.exec(sql("rls.sql"));
  await db.exec(sql("commerce.sql"));
  for (const m of migrationFiles()) await db.exec(sql(`migrations/${m}`));
  return db;
}
