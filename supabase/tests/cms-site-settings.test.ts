/**
 * SQL contract tests for 20261230_cms_site_settings.sql — LOCAL SIMULATION on PGlite (fake auth.uid(), no PostgREST, no real JWT).
 * They prove the policy/function logic for the shared site settings; they do NOT prove behaviour on a hosted Supabase project.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { buildCleanDb } from "../../scripts/lib/migrated-db.mjs";
import { DEFAULT_SITE_CONTENT } from "../../src/lib/site-content";
import { pickSiteSettings, SITE_SETTING_STRING_KEYS, validateSiteSettings } from "../../src/lib/shared-site-content";

const U = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const ADMIN = U(1), CUSTOMER = U(2), SELLER = U(3), BANNED_ADMIN = U(4);
let db: PGlite;

async function as<T = Record<string, unknown>>(uid: string | null, q: string) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false);`);
  await db.exec(`set role ${uid ? "authenticated" : "anon"};`);
  try { return (await db.query<T>(q)).rows; } finally { await db.exec("reset role;"); }
}
const svc = async <T = Record<string, unknown>>(q: string) => { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); return (await db.query<T>(q)).rows; };
const lit = (o: unknown) => `$j$${JSON.stringify(o)}$j$::jsonb`;
const publish = (uid: string | null, settings: unknown, expected = 0) => as(uid, `select public.cms_publish_site_settings(${lit(settings)}, ${expected}) as r`);
type Pub = { r: { revision_number: number; content: { settings: Record<string, unknown> } } | null };
const read = (uid: string | null = null) => as<Pub>(uid, `select public.cms_get_published('site-settings') as r`).then((x) => x[0].r);
const DEFAULTS = pickSiteSettings(DEFAULT_SITE_CONTENT);

beforeAll(async () => {
  db = await buildCleanDb();
  for (const [id, role] of [[ADMIN, "admin"], [CUSTOMER, "customer"], [SELLER, "seller"], [BANNED_ADMIN, "admin"]] as const) {
    await db.exec(`insert into auth.users (id, email) values ('${id}', '${id}@t.dev'); insert into public.profiles (id, role) values ('${id}', '${role}') on conflict (id) do update set role = excluded.role;`);
  }
  await db.exec(`update public.profiles set is_banned = true where id = '${BANNED_ADMIN}'`);
}, 120_000);
afterAll(async () => { await db.close(); });

describe("key list parity (TypeScript <-> SQL)", () => {
  it("the SQL string-key allowlist equals SITE_SETTING_STRING_KEYS", () => {
    const sql = readFileSync(join(__dirname, "../migrations/20261230_cms_site_settings.sql"), "utf8");
    const block = sql.match(/str_keys text\[\] := array\[([\s\S]*?)\];/)![1];
    const keys = [...block.matchAll(/'([A-Za-z0-9]+)'/g)].map((m) => m[1]);
    expect([...keys].sort()).toEqual([...SITE_SETTING_STRING_KEYS].sort());
  });
  it("the shipped defaults are valid for both the TypeScript and the SQL validator", async () => {
    expect(validateSiteSettings(DEFAULTS)).toEqual([]);
    await svc(`select public.cms_validate_site_settings(${lit(DEFAULTS)})`);
  });
});

describe("nothing is public until an admin publishes", () => {
  it("anon/customer read null before the first publish", async () => {
    expect(await read(null)).toBeNull();
    expect(await read(CUSTOMER)).toBeNull();
  });
  it("an admin publish persists, is returned to anonymous visitors and customers (same revision), and bumps the revision", async () => {
    const s = { ...DEFAULTS, heroTitleHighlight: "منتشرشده", contactEmail: "hello@example.com", contactPhone: "" };
    const r = await publish(ADMIN, s, 0);
    expect(JSON.stringify(r)).toContain("revision_number");
    for (const who of [null, CUSTOMER, SELLER]) {
      const got = await read(who);
      expect(got!.revision_number).toBe(1);
      expect(got!.content.settings.heroTitleHighlight).toBe("منتشرشده");
      expect(got!.content.settings.contactEmail).toBe("hello@example.com");
      expect(got!.content.settings.contactPhone).toBe("");
    }
    await publish(ADMIN, { ...s, contactPhone: "+98 912 000 0000" }, 1);
    const g2 = await read(null);
    expect(g2!.revision_number).toBe(2);
    expect(g2!.content.settings.contactPhone).toBe("+98 912 000 0000");
  });
  it("history is kept: the previous revision is superseded and immutable", async () => {
    const rows = await svc<{ revision_number: number; status: string }>(`select r.revision_number, r.status from public.cms_page_revisions r join public.cms_pages p on p.id = r.page_id where p.slug = 'site-settings' order by 1`);
    expect(rows).toEqual([{ revision_number: 1, status: "superseded" }, { revision_number: 2, status: "published" }]);
    await expect(svc(`update public.cms_page_revisions set content = '{"sections":[]}'::jsonb where revision_number = 1`)).rejects.toThrow(/immutable/);
  });
  it("a stale expected revision is a conflict and changes nothing", async () => {
    await expect(publish(ADMIN, { ...DEFAULTS, footerTagline: "stale" }, 1)).rejects.toThrow(/edit conflict/);
    await expect(publish(ADMIN, { ...DEFAULTS, footerTagline: "stale" }, 0)).rejects.toThrow(/edit conflict/);
    expect((await read(null))!.content.settings.footerTagline).not.toBe("stale");
  });
  it("an unpublished draft revision of the same page (page-builder flow) is never returned publicly", async () => {
    const pid = (await svc<{ id: string }>(`select id from public.cms_pages where slug = 'site-settings'`))[0].id;
    await as(ADMIN, `select public.cms_save_draft('${pid}', ${lit({ schemaVersion: 1, sections: [], settings: { ...DEFAULTS, footerTagline: "SECRET-DRAFT" } })}, 0)`);
    expect(JSON.stringify(await read(null))).not.toContain("SECRET-DRAFT");
    const direct = await as(null, `select content::text from public.cms_page_revisions`);
    expect(JSON.stringify(direct)).not.toContain("SECRET-DRAFT");
    const asAdmin = await as(ADMIN, `select content::text from public.cms_page_revisions`);
    expect(JSON.stringify(asAdmin)).toContain("SECRET-DRAFT"); // admins may see drafts
  });
});

describe("authorization (database-enforced, not UI)", () => {
  it("anon, customer, seller and a banned admin cannot publish", async () => {
    for (const who of [null, CUSTOMER, SELLER, BANNED_ADMIN]) {
      await expect(publish(who, { ...DEFAULTS, footerTagline: "hijack" }, 2), String(who)).rejects.toThrow();
    }
    expect(JSON.stringify(await read(null))).not.toContain("hijack");
  });
  it("no API role can write the CMS tables directly", async () => {
    for (const who of [null, CUSTOMER, SELLER, ADMIN]) {
      await expect(as(who, `update public.cms_pages set title = 'x' where slug = 'site-settings'`), String(who)).rejects.toThrow();
      await expect(as(who, `insert into public.cms_page_revisions (page_id, revision_number, content) select id, 99, '{"sections":[]}'::jsonb from public.cms_pages limit 1`), String(who)).rejects.toThrow();
    }
  });
  it("only authenticated users can even call the publish function (anon has no EXECUTE)", async () => {
    const r = await svc<{ anon: boolean; auth: boolean }>(`select has_function_privilege('anon', 'public.cms_publish_site_settings(jsonb,int)', 'execute') anon, has_function_privilege('authenticated', 'public.cms_publish_site_settings(jsonb,int)', 'execute') auth`);
    expect(r[0]).toEqual({ anon: false, auth: true });
  });
  it("every publish is audited with the actor", async () => {
    const rows = await svc<{ actor: string; action: string }>(`select actor::text, action from public.cms_audit_log where action = 'settings.publish' order by id`);
    expect(rows.length).toBe(2);
    expect(rows.every((x) => x.actor === ADMIN)).toBe(true);
  });
});

describe("server-side validation (the client check is only a convenience)", () => {
  const bad: [string, unknown][] = [
    ["unknown key", { ...DEFAULTS, evil: "x" }],
    ["markup", { ...DEFAULTS, aboutBody: "hi <script>alert(1)</script>" }],
    ["img tag in a step", { ...DEFAULTS, steps: [{ num: "1", title: "<img src=x onerror=1>", desc: "" }] }],
    ["javascript: link", { ...DEFAULTS, ctaPrimaryHref: "javascript:alert(1)" }],
    ["data: image", { ...DEFAULTS, heroImage: "data:image/png;base64,AAAA" }],
    ["protocol-relative link", { ...DEFAULTS, aboutCtaHref: "//evil.example/x" }],
    ["http link", { ...DEFAULTS, ctaSecondaryHref: "http://example.com" }],
    ["non-telegram host", { ...DEFAULTS, telegramUrl: "https://evil.example/t.me/x" }],
    ["bad e-mail", { ...DEFAULTS, contactEmail: "not-an-email" }],
    ["bad phone", { ...DEFAULTS, contactPhone: "call me maybe" }],
    ["css colour injection", { ...DEFAULTS, colorBackground: "red; background:url(x)" }],
    ["non-string value", { ...DEFAULTS, brandName: 5 }],
    ["too many steps", { ...DEFAULTS, steps: Array.from({ length: 13 }, () => ({ num: "1", title: "t", desc: "d" })) }],
    ["category with bad link", { ...DEFAULTS, categories: [{ id: "a", title: "t", desc: "", image: "", href: "javascript:1" }] }],
    ["oversize", { ...DEFAULTS, aboutBody: "x".repeat(70000) }],
    ["not an object", ["a"]],
  ];
  for (const [name, v] of bad) {
    it(`rejects: ${name} (database) and the TypeScript validator agrees`, async () => {
      await expect(publish(ADMIN, v, 2)).rejects.toThrow();
      expect(validateSiteSettings(v).length, name).toBeGreaterThan(0);
    });
  }
  it("still the old content after all the rejected attempts", async () => {
    expect((await read(null))!.revision_number).toBe(2);
  });
  it("cms_validate_content also checks content.settings when a page carries them", async () => {
    await expect(svc(`select public.cms_validate_content(${lit({ schemaVersion: 1, sections: [], settings: { evil: 1 } })})`)).rejects.toThrow(/unknown setting/);
  });
  it("optional values may be empty strings (nothing is forced public)", async () => {
    await publish(ADMIN, { ...DEFAULTS, contactEmail: "", contactPhone: "", telegramUrl: "", telegramLabel: "" }, 2);
    const s = (await read(null))!.content.settings;
    expect([s.contactEmail, s.contactPhone, s.telegramUrl]).toEqual(["", "", ""]);
  });
});

describe("migration hygiene", () => {
  it("is recorded in app_migrations and the down script restores the foundation validator", async () => {
    expect((await svc(`select name from public.app_migrations where name = '20261230_cms_site_settings'`)).length).toBe(1);
    const down = readFileSync(join(__dirname, "../migrations_down/20261230_cms_site_settings.down.sql"), "utf8");
    await db.exec(down);
    expect((await svc<{ n: string }>(`select count(*) n from pg_proc where proname in ('cms_publish_site_settings','cms_validate_site_settings')`))[0].n).toBeDefined();
    expect(Number((await svc<{ n: string }>(`select count(*) n from pg_proc where proname in ('cms_publish_site_settings','cms_validate_site_settings')`))[0].n)).toBe(0);
    // published data is NOT deleted by the rollback
    expect((await read(null))!.revision_number).toBe(4); // 3 was the private draft revision created in the draft-privacy test
    // and the migration is re-runnable
    await db.exec(readFileSync(join(__dirname, "../migrations/20261230_cms_site_settings.sql"), "utf8"));
    await db.exec(readFileSync(join(__dirname, "../migrations/20261230_cms_site_settings.sql"), "utf8"));
    await publish(ADMIN, DEFAULTS, 4);
  });
});
