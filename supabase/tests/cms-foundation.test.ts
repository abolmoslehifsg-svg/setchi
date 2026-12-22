/**
 * SQL contract tests for 20261229_cms_foundation.sql — LOCAL SIMULATION on PGlite (fake auth.uid(), no PostgREST, no real JWT).
 * They prove the policy/function logic; they do NOT prove behaviour on a hosted Supabase project.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { buildCleanDb } from "../../scripts/lib/migrated-db.mjs";
import { SECTION_TYPES } from "../../src/lib/page-builder/registry-defs";

const U = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const ADMIN = U(1), CUSTOMER = U(2), SELLER = U(3), BANNED_ADMIN = U(4), ADMIN2 = U(5);
let db: PGlite;

async function as<T = Record<string, unknown>>(uid: string | null, q: string) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false);`);
  await db.exec(`set role ${uid ? "authenticated" : "anon"};`);
  try { return (await db.query<T>(q)).rows; } finally { await db.exec("reset role;"); }
}
const svc = async <T = Record<string, unknown>>(q: string) => { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); return (await db.query<T>(q)).rows; };
const lit = (o: unknown) => `$j$${JSON.stringify(o)}$j$::jsonb`;
const hero = (title: string, id = "hero-1") => ({ id, type: "hero", enabled: true, props: { title } });
const content = (...s: unknown[]) => ({ schemaVersion: 1, sections: s });

beforeAll(async () => {
  db = await buildCleanDb();
  for (const [id, role] of [[ADMIN, "admin"], [CUSTOMER, "customer"], [SELLER, "seller"], [BANNED_ADMIN, "admin"], [ADMIN2, "super_admin"]] as const) {
    await db.exec(`insert into auth.users (id, email) values ('${id}', '${id}@t.dev'); insert into public.profiles (id, role) values ('${id}', '${role}') on conflict (id) do update set role = excluded.role;`);
  }
  await db.exec(`update public.profiles set is_banned = true where id = '${BANNED_ADMIN}'`);
}, 120_000);
afterAll(async () => { await db.close(); });

const create = (slug: string, c: unknown = content(hero("v1")), uid = ADMIN) =>
  as<{ id: string }>(uid, `select public.cms_create_page('${slug}', 'Title ${slug}', ${lit(c)}) as id`).then((r) => r[0].id);
const pub = (slug: string, uid: string | null = null) => as<{ r: { content: { sections: { props: { title: string } }[] }; revision_number: number } | null }>(uid, `select public.cms_get_published('${slug}') as r`).then((r) => r[0].r);
const version = async (pid: string) => Number((await svc<{ v: number }>(`select r.version as v from public.cms_pages p join public.cms_page_revisions r on r.id = p.draft_revision_id where p.id = '${pid}'`))[0]?.v ?? 0);

describe("allowlist and structure", () => {
  it("SQL allowlist equals the TypeScript registry", async () => {
    const r = await svc<{ t: string[] }>(`select public.cms_allowed_section_types() as t`);
    expect([...r[0].t].sort()).toEqual([...SECTION_TYPES].sort());
  });
  it("rejects unknown types, duplicate ids, bad ids, >60 sections, non-array sections and oversized content", async () => {
    const bad: unknown[] = [
      content({ id: "a", type: "script", props: {} }),
      content(hero("x", "a"), hero("y", "a")),
      content({ id: "bad id", type: "hero", props: {} }),
      { schemaVersion: 1, sections: Array.from({ length: 61 }, (_, i) => hero("x", `h${i}`)) },
      { schemaVersion: 1, sections: "no" },
      content({ id: "big", type: "rich-text", props: { body: "x".repeat(300000) } }),
    ];
    for (const b of bad) await expect(as(ADMIN, `select public.cms_create_page('bad-${Math.random().toString(36).slice(2, 8)}', 'T', ${lit(b)})`)).rejects.toThrow();
    expect(Number((await svc<{ n: string }>(`select count(*) n from public.cms_pages where slug like 'bad-%'`))[0].n)).toBe(0);
  });
  it("slug rules", async () => {
    for (const s of ["Bad Slug", "has_underscore", "-lead", "a--b", ""]) await expect(as(ADMIN, `select public.cms_create_page('${s}', 'T')`)).rejects.toThrow();
  });
});

describe("authorization", () => {
  it("only admins can call the write RPCs (customer, seller, anonymous, banned admin refused)", async () => {
    const pid = await create("auth-page");
    const calls = [
      `select public.cms_create_page('x-page', 'T')`,
      `select public.cms_save_draft('${pid}', ${lit(content())}, 1)`,
      `select public.cms_publish('${pid}', 1)`,
      `select public.cms_restore_revision('${pid}', '${U(9)}', false)`,
      `select public.cms_update_page_meta('${pid}', 't', '', '', '')`,
      `select public.cms_archive_page('${pid}', true)`,
    ];
    for (const uid of [CUSTOMER, SELLER]) for (const q of calls) await expect(as(uid, q), `${uid} ${q}`).rejects.toThrow(/not allowed/);
    for (const q of calls) await expect(as(null, q)).rejects.toThrow(/permission denied/);
    expect((await svc<{ b: boolean }>(`select is_banned b from public.profiles where id = '${BANNED_ADMIN}'`))[0].b).toBe(true); // precondition
    for (const q of calls) await expect(as(BANNED_ADMIN, q), q).rejects.toThrow(/not allowed/);
    expect(Number((await svc<{ n: string }>(`select count(*) n from public.cms_pages where slug = 'x-page'`))[0].n)).toBe(0);
  });
  it("super_admin counts as admin", async () => {
    await expect(create("super-page", content(hero("s")), ADMIN2)).resolves.toBeTruthy();
  });
  it("no API role can write the tables directly", async () => {
    const pid = await create("direct-write");
    for (const uid of [null, CUSTOMER, SELLER, ADMIN]) {
      await expect(as(uid, `insert into public.cms_pages (slug, title) values ('hack', 'x')`)).rejects.toThrow(/permission denied/);
      await expect(as(uid, `update public.cms_pages set status = 'published' where id = '${pid}'`)).rejects.toThrow(/permission denied/);
      await expect(as(uid, `delete from public.cms_pages where id = '${pid}'`)).rejects.toThrow(/permission denied/);
      await expect(as(uid, `update public.cms_page_revisions set content = '{}'::jsonb`)).rejects.toThrow(/permission denied/);
      await expect(as(uid, `insert into public.cms_audit_log (action) values ('x')`)).rejects.toThrow(/permission denied/);
    }
  });
});

describe("draft vs published separation", () => {
  it("a draft is invisible to the public (function, tables) and to non-admins; admins see it", async () => {
    const pid = await create("draft-only", content(hero("secret draft")));
    expect(await pub("draft-only")).toBeNull();
    for (const uid of [null, CUSTOMER, SELLER]) {
      expect(await as(uid, `select id from public.cms_pages where id = '${pid}'`)).toHaveLength(0);
      expect(await as(uid, `select id from public.cms_page_revisions where page_id = '${pid}'`)).toHaveLength(0);
    }
    expect(await as(ADMIN, `select id from public.cms_page_revisions where page_id = '${pid}'`)).toHaveLength(1);
  });
  it("publishing makes exactly the published revision public; later draft edits stay private until published", async () => {
    const pid = await create("live-page", content(hero("v1")));
    await as(ADMIN, `select public.cms_publish('${pid}', ${await version(pid)})`);
    expect((await pub("live-page"))!.content.sections[0].props.title).toBe("v1");
    // new draft on top of the published page
    await as(ADMIN, `select public.cms_save_draft('${pid}', ${lit(content(hero("v2 draft")))}, 0)`);
    expect((await pub("live-page"))!.content.sections[0].props.title).toBe("v1");
    const publicRev = await as(null, `select content from public.cms_page_revisions where page_id = '${pid}'`);
    expect(JSON.stringify(publicRev)).not.toContain("v2 draft");
    await as(ADMIN, `select public.cms_publish('${pid}', ${await version(pid)})`);
    expect((await pub("live-page"))!.content.sections[0].props.title).toBe("v2 draft");
  });
  it("archived pages are not public", async () => {
    const pid = await create("arch-page");
    await as(ADMIN, `select public.cms_publish('${pid}', ${await version(pid)})`);
    expect(await pub("arch-page")).not.toBeNull();
    await as(ADMIN, `select public.cms_archive_page('${pid}', true)`);
    expect(await pub("arch-page")).toBeNull();
    await expect(as(ADMIN, `select public.cms_save_draft('${pid}', ${lit(content())}, 0)`)).rejects.toThrow(/archived/);
    await as(ADMIN, `select public.cms_archive_page('${pid}', false)`);
    expect(await pub("arch-page")).not.toBeNull();
  });
});

describe("autosave, concurrency, atomic publish", () => {
  it("autosave updates the working draft in place and bumps the version", async () => {
    const pid = await create("autosave");
    const v1 = await version(pid);
    const r = await as<{ r: { version: number; revision_number: number } }>(ADMIN, `select public.cms_save_draft('${pid}', ${lit(content(hero("a")))}, ${v1}) as r`);
    expect(r[0].r.version).toBe(v1 + 1);
    await as(ADMIN, `select public.cms_save_draft('${pid}', ${lit(content(hero("b")))}, ${v1 + 1})`);
    expect(Number((await svc<{ n: string }>(`select count(*) n from public.cms_page_revisions where page_id = '${pid}'`))[0].n)).toBe(1);
  });
  it("a stale editor gets a conflict and overwrites nothing", async () => {
    const pid = await create("conflict", content(hero("base")));
    const v = await version(pid);
    await as(ADMIN, `select public.cms_save_draft('${pid}', ${lit(content(hero("editor A")))}, ${v})`);
    await expect(as(ADMIN2, `select public.cms_save_draft('${pid}', ${lit(content(hero("editor B")))}, ${v})`)).rejects.toThrow(/edit conflict/);
    await expect(as(ADMIN2, `select public.cms_publish('${pid}', ${v})`)).rejects.toThrow(/edit conflict/);
    const rows = await svc<{ c: string }>(`select content::text c from public.cms_page_revisions where page_id = '${pid}'`);
    expect(rows[0].c).toContain("editor A");
    expect(rows[0].c).not.toContain("editor B");
  });
  it("a failed publish leaves the live page untouched (atomic)", async () => {
    const pid = await create("atomic", content(hero("live v1")));
    await as(ADMIN, `select public.cms_publish('${pid}', ${await version(pid)})`);
    await as(ADMIN, `select public.cms_save_draft('${pid}', ${lit(content(hero("good draft")))}, 0)`);
    // corrupt the draft behind the RPC's back (operator write) so publish-time validation fails
    await svc(`update public.cms_page_revisions set content = '{"schemaVersion":1,"sections":[{"id":"x","type":"script","props":{}}]}'::jsonb where id = (select draft_revision_id from public.cms_pages where id = '${pid}')`);
    await expect(as(ADMIN, `select public.cms_publish('${pid}', ${await version(pid)})`)).rejects.toThrow(/not allowed/);
    expect((await pub("atomic"))!.content.sections[0].props.title).toBe("live v1");
    const st = await svc<{ s: string }>(`select r.status s from public.cms_pages p join public.cms_page_revisions r on r.id = p.published_revision_id where p.id = '${pid}'`);
    expect(st[0].s).toBe("published");
  });
  it("publish without a draft is refused", async () => {
    const pid = await create("no-draft");
    await as(ADMIN, `select public.cms_publish('${pid}', ${await version(pid)})`);
    await expect(as(ADMIN, `select public.cms_publish('${pid}', 1)`)).rejects.toThrow(/no draft/);
  });
});

describe("revisions, restore and rollback", () => {
  it("published revisions are immutable and cannot be deleted, even for the operator", async () => {
    const pid = await create("immutable", content(hero("fixed")));
    await as(ADMIN, `select public.cms_publish('${pid}', ${await version(pid)})`);
    await expect(svc(`update public.cms_page_revisions set content = '{"schemaVersion":1,"sections":[]}'::jsonb where page_id = '${pid}'`)).rejects.toThrow(/immutable/);
    await expect(svc(`delete from public.cms_page_revisions where page_id = '${pid}'`)).rejects.toThrow(/cannot be deleted/);
    await expect(svc(`update public.cms_page_revisions set status = 'draft' where page_id = '${pid}'`)).rejects.toThrow(/illegal revision status/);
  });
  it("restore copies an old revision into a new draft without touching history; publish=true rolls the live page back atomically", async () => {
    const pid = await create("history", content(hero("first")));
    await as(ADMIN, `select public.cms_publish('${pid}', ${await version(pid)})`);
    await as(ADMIN, `select public.cms_save_draft('${pid}', ${lit(content(hero("second")))}, 0)`);
    await as(ADMIN, `select public.cms_publish('${pid}', ${await version(pid)})`);
    expect((await pub("history"))!.content.sections[0].props.title).toBe("second");
    const revs = await as<{ id: string; revision_number: number; status: string }>(ADMIN, `select id, revision_number, status from public.cms_page_revisions where page_id = '${pid}' order by revision_number`);
    expect(revs.map((r) => r.status)).toEqual(["superseded", "published"]);
    // restore as draft only: live page unchanged
    await as(ADMIN, `select public.cms_restore_revision('${pid}', '${revs[0].id}', false)`);
    expect((await pub("history"))!.content.sections[0].props.title).toBe("second");
    // rollback = restore + publish
    await as(ADMIN, `select public.cms_restore_revision('${pid}', '${revs[0].id}', true)`);
    expect((await pub("history"))!.content.sections[0].props.title).toBe("first");
    const after = await as<{ revision_number: number; status: string }>(ADMIN, `select revision_number, status from public.cms_page_revisions where page_id = '${pid}' order by revision_number`);
    expect(after.length).toBeGreaterThanOrEqual(3);           // history grew, nothing was rewritten
    expect(after.filter((r) => r.status === "published")).toHaveLength(1);
  });
  it("cannot restore a revision of another page", async () => {
    const a = await create("page-a"); const b = await create("page-b");
    const rb = (await svc<{ id: string }>(`select id from public.cms_page_revisions where page_id = '${b}' limit 1`))[0].id;
    await expect(as(ADMIN, `select public.cms_restore_revision('${a}', '${rb}', false)`)).rejects.toThrow(/not found/);
  });
});

describe("metadata and audit", () => {
  it("SEO metadata is validated (og_image must be https or a site path)", async () => {
    const pid = await create("seo-page");
    await as(ADMIN, `select public.cms_update_page_meta('${pid}', 'عنوان', 'سئو', 'توضیح', 'https://cdn.example/og.jpg')`);
    await expect(as(ADMIN, `select public.cms_update_page_meta('${pid}', 't', '', '', 'javascript:alert(1)')`)).rejects.toThrow();
    await expect(as(ADMIN, `select public.cms_update_page_meta('${pid}', '', '', '', '')`)).rejects.toThrow();
    const p = await pub("seo-page");
    expect(p).toBeNull(); // still a draft
  });
  it("important actions are logged, and only admins can read the log", async () => {
    const pid = await create("audited");
    await as(ADMIN, `select public.cms_publish('${pid}', ${await version(pid)})`);
    const log = await as<{ action: string }>(ADMIN, `select action from public.cms_audit_log where page_id = '${pid}' order by id`);
    expect(log.map((l) => l.action)).toEqual(["page.create", "page.publish"]);
    for (const uid of [null, CUSTOMER, SELLER]) {
      if (uid === null) await expect(as(uid, `select * from public.cms_audit_log`)).rejects.toThrow(/permission denied/);
      else expect(await as(uid, `select * from public.cms_audit_log`)).toHaveLength(0);
    }
  });
});

describe("function surface", () => {
  it("every cms SECURITY DEFINER function pins search_path and is not executable by PUBLIC", async () => {
    const rows = await svc<{ proname: string; cfg: string[] | null; pub: boolean }>(`select p.proname, p.proconfig cfg,
      has_function_privilege('public', p.oid, 'execute') as pub from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname like '%cms%' and p.prosecdef`);
    expect(rows.length).toBeGreaterThanOrEqual(7);
    for (const r of rows) {
      expect(JSON.stringify(r.cfg), r.proname).toMatch(/search_path=public, pg_temp/);
      expect(r.pub, r.proname).toBe(false);
    }
  });
  it("anon can only execute the public read and the pure validators", async () => {
    const rows = await svc<{ proname: string }>(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname like '%cms%' and has_function_privilege('anon', p.oid, 'execute') order by 1`);
    expect(rows.map((r) => r.proname)).toEqual(["cms_allowed_section_types", "cms_get_published", "cms_validate_content", "cms_validate_site_settings"]);
  });
  it("the rollback script removes everything and the migration can be re-applied", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const sql = (f: string) => readFileSync(resolve(__dirname, "..", f), "utf8");
    const fresh = await buildCleanDb();
    await fresh.exec(sql("migrations_down/20261229_cms_foundation.down.sql"));
    expect(String((await fresh.query<{ n: string }>(`select count(*) n from pg_class where relname like 'cms_%'`)).rows[0].n)).toBe("0");
    await fresh.exec(sql("migrations/20261229_cms_foundation.sql"));
    await fresh.exec(sql("migrations/20261229_cms_foundation.sql")); // re-runnable
    await fresh.close();
  });
});
