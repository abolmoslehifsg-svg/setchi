/**
 * SQL tests for migration 20261226_style_advisor_profiles.sql (PGlite = Postgres 17 in WASM, hand-made roles, fake auth.uid(),
 * FAKE storage schema). The real Supabase Storage service and its policy evaluation were NOT tested.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

const mig = readFileSync(resolve(__dirname, "../migrations/20261226_style_advisor_profiles.sql"), "utf8");
const U = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const A = U(1), B = U(2);
let db: PGlite;
async function as<T = Record<string, unknown>>(uid: string | null, q: string) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${uid ? "authenticated" : "anon"};`);
  try { return (await db.query<T>(q)).rows; } finally { await db.exec("reset role;"); }
}
const fails = async (uid: string | null, q: string) => { try { await as(uid, q); return null; } catch (e) { return String((e as Error).message); } };
const su = async <T = Record<string, unknown>>(q: string) => { await db.exec("reset role;"); return (await db.query<T>(q)).rows; };

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
    create table public.profiles (id uuid primary key);
    create table public.app_migrations (name text primary key);
    grant usage on schema public to anon, authenticated;
    create schema storage; grant usage on schema storage to anon, authenticated;
    create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid);
    alter table storage.objects enable row level security;
    grant select, insert, update, delete on storage.objects to anon, authenticated;
    insert into public.profiles (id) values ('${A}'), ('${B}');`);
  await db.exec(mig);
  await db.exec(mig); // re-runnable
});

describe("style_profiles table", () => {
  it("each user reads, writes and deletes only their own row; anon has no access", async () => {
    await as(A, `insert into public.style_profiles (user_id, profile) values ('${A}', '{"heightCm":175}')`);
    await as(B, `insert into public.style_profiles (user_id, profile) values ('${B}', '{"heightCm":160}')`);
    expect((await as<{ user_id: string }>(A, "select user_id from public.style_profiles")).map((r) => r.user_id)).toEqual([A]);
    expect(await as(A, `update public.style_profiles set profile = '{"x":1}' where user_id = '${B}' returning 1`)).toEqual([]);
    expect(await as(A, `delete from public.style_profiles where user_id = '${B}' returning 1`)).toEqual([]);
    expect(await fails(A, `insert into public.style_profiles (user_id, profile) values ('${B}', '{}')`)).toMatch(/row-level security/);
    expect(await fails(null, "select * from public.style_profiles")).toMatch(/permission denied/);
    expect(await su(`select count(*)::int n from public.style_profiles`)).toEqual([{ n: 2 }]);
  });
  it("a user can not move their row to someone else", async () => {
    expect(await fails(A, `update public.style_profiles set user_id = '${B}' where user_id = '${A}'`)).not.toBeNull();
  });
  it("constraints: profile must be a small JSON object; photo_path only the owner's own fixed path", async () => {
    expect(await fails(A, `update public.style_profiles set profile = '[1]' where user_id = '${A}'`)).toMatch(/profile_is_object/);
    expect(await fails(A, `update public.style_profiles set profile = jsonb_build_object('x', repeat('a', 6000)) where user_id = '${A}'`)).toMatch(/profile_size/);
    expect(await fails(A, `update public.style_profiles set photo_path = '${B}/photo' where user_id = '${A}'`)).toMatch(/photo_path/);
    expect(await fails(A, `update public.style_profiles set photo_path = '${A}/other' where user_id = '${A}'`)).toMatch(/photo_path/);
    await as(A, `update public.style_profiles set photo_path = '${A}/photo' where user_id = '${A}'`);
  });
  it("updated_at moves on update; deleting the profile removes the row", async () => {
    const before = (await su<{ t: string }>(`select updated_at::text t from public.style_profiles where user_id = '${A}'`))[0].t;
    await new Promise((r) => setTimeout(r, 5));
    await as(A, `update public.style_profiles set profile = '{"heightCm":176}' where user_id = '${A}'`);
    expect((await su<{ t: string }>(`select updated_at::text t from public.style_profiles where user_id = '${A}'`))[0].t).not.toBe(before);
    await su(`delete from public.profiles where id = '${B}'`);
    expect(await su(`select 1 from public.style_profiles where user_id = '${B}'`)).toEqual([]);
  });
  it("records itself in app_migrations", async () => {
    expect(await su(`select name from public.app_migrations where name = '20261226_style_advisor_profiles'`)).toHaveLength(1);
  });
});

describe("style-photos bucket (fake storage schema)", () => {
  it("is private, 5 MB, images only", async () => {
    expect(await su(`select public, file_size_limit::int l, allowed_mime_types m from storage.buckets where id = 'style-photos'`)).toEqual([{ public: false, l: 5242880, m: ["image/jpeg", "image/png", "image/webp"] }]);
  });
  it("a user can use only their own '<uid>/photo' object", async () => {
    await as(A, `insert into storage.objects (bucket_id, name) values ('style-photos', '${A}/photo')`);
    expect(await fails(A, `insert into storage.objects (bucket_id, name) values ('style-photos', '${B}/photo')`)).toMatch(/row-level security/);
    expect(await fails(A, `insert into storage.objects (bucket_id, name) values ('style-photos', '${A}/extra.jpg')`)).toMatch(/row-level security/);
    await su(`insert into storage.objects (bucket_id, name) values ('style-photos', '${U(2)}/photo')`);
    expect((await as<{ name: string }>(A, "select name from storage.objects where bucket_id = 'style-photos'")).map((r) => r.name)).toEqual([`${A}/photo`]);
    expect(await as(A, `delete from storage.objects where name = '${U(2)}/photo' returning 1`)).toEqual([]);
    expect(await as(null, "select name from storage.objects where bucket_id = 'style-photos'")).toEqual([]);
    expect(await as(A, `delete from storage.objects where name = '${A}/photo' returning 1`)).toHaveLength(1);
  });
});
