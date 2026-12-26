// Regenerates the EXPECTED blocks of supabase/reconcile/PRODUCTION_DRIFT_AUDIT.sql from a clean, fully migrated PGlite database.
//   node scripts/gen-drift-expectations.mjs          rewrite the file
//   node scripts/gen-drift-expectations.mjs --check  exit 1 if the file is stale (used by the test-suite)
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildCleanDb, migrationFiles, supabaseDir } from "./lib/migrated-db.mjs";

const FILE = resolve(supabaseDir, "reconcile", "PRODUCTION_DRIFT_AUDIT.sql");
const NORM = (x) => `md5(regexp_replace(lower(${x}), '\\s+', '', 'g'))`;
const lit = (v, t) => (v === null || v === undefined ? `null::${t}` : t === "boolean" ? String(v) : t === "bigint" ? `${v}::bigint` : `'${String(v).replace(/'/g, "''")}'`);

export async function generate() {
  const db = await buildCleanDb();
  const q = async (s) => (await db.query(s)).rows;
  const blocks = {};
  const mig = migrationFiles().map((f) => [f.replace(/\.sql$/, ""), /insert into public\.app_migrations/.test(readFileSync(resolve(supabaseDir, "migrations", f), "utf8"))]);
  blocks.migrations = { head: "exp_migrations(name, records_itself)", types: ["text", "boolean"], rows: mig };
  blocks.tables = { head: "exp_tables(tbl)", types: ["text"], rows: (await q(`select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p') order by 1`)).map((r) => [r.relname]) };
  blocks.columns = { head: "exp_columns(tbl, col, typ)", types: ["text", "text", "text"], rows: (await q(`select c.relname, a.attname, format_type(a.atttypid, a.atttypmod) as t from pg_attribute a join pg_class c on c.oid = a.attrelid where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p') and a.attnum > 0 and not a.attisdropped order by 1, a.attnum`)).map((r) => [r.relname, r.attname, r.t]) };
  blocks.functions = { head: "exp_functions(name, args, secdef, pinned, anon_x, auth_x, public_x)", types: ["text", "text", "boolean", "boolean", "boolean", "boolean", "boolean"], rows: (await q(`select p.proname, pg_get_function_identity_arguments(p.oid) as args, p.prosecdef,
      coalesce((select regexp_replace(c, '"', '', 'g') from unnest(p.proconfig) c where c like 'search_path=%'), '') ~ 'pg_temp$' as pinned,
      has_function_privilege('anon', p.oid, 'execute') as ax, has_function_privilege('authenticated', p.oid, 'execute') as ux,
      exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') as px
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind in ('f','p') and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') order by 1, 2`)).map((r) => [r.proname, r.args, r.prosecdef, r.pinned, r.ax, r.ux, r.px]) };
  blocks.triggers = { head: "exp_triggers(tbl, name, timing, events, lvl, fn, enabled)", types: Array(7).fill("text"), rows: (await q(`select c.relname,  t.tgname,
      case when (t.tgtype & 64) > 0 then 'INSTEAD OF' when (t.tgtype & 2) > 0 then 'BEFORE' else 'AFTER' end as timing,
      concat_ws(' or ', case when (t.tgtype & 4) > 0 then 'INSERT' end, case when (t.tgtype & 8) > 0 then 'DELETE' end, case when (t.tgtype & 16) > 0 then 'UPDATE' end, case when (t.tgtype & 32) > 0 then 'TRUNCATE' end) as events,
      case when (t.tgtype & 1) > 0 then 'ROW' else 'STATEMENT' end as lvl, (select p.proname from pg_proc p where p.oid = t.tgfoid) as fn, t.tgenabled::text as en
    from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = 'public'::regnamespace and not t.tgisinternal order by 1, 2`)).map((r) => [r.relname, r.tgname, r.timing, r.events, r.lvl, r.fn, r.en]) };
  blocks.rls = { head: "exp_rls(tbl, rls, forced)", types: ["text", "boolean", "boolean"], rows: (await q(`select c.relname, c.relrowsecurity, c.relforcerowsecurity from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p') order by 1`)).map((r) => [r.relname, r.relrowsecurity, r.relforcerowsecurity]) };
  blocks.policies = { head: "exp_policies(tbl, name, cmd, roles, permissive, qual_md5, check_md5)", types: Array(7).fill("text"), rows: (await q(`select p.tablename, p.policyname, p.cmd, p.roles::text as roles, p.permissive, ${NORM("coalesce(p.qual, '')")} as qm, ${NORM("coalesce(p.with_check, '')")} as cm from pg_policies p where p.schemaname = 'public' order by 1, 2`)).map((r) => [r.tablename, r.policyname, r.cmd, r.roles, r.permissive, r.qm, r.cm]) };
  blocks.indexes = { head: "exp_indexes(tbl, name, def_md5)", types: Array(3).fill("text"), rows: (await q(`select i.tablename, i.indexname, ${NORM("i.indexdef")} as m from pg_indexes i where i.schemaname = 'public' order by 1, 2`)).map((r) => [r.tablename, r.indexname, r.m]) };
  blocks.constraints = { head: "exp_constraints(tbl, name, typ, def_md5)", types: Array(4).fill("text"), rows: (await q(`select c.relname, k.conname, k.contype::text as t, ${NORM("pg_get_constraintdef(k.oid)")} as m from pg_constraint k join pg_class c on c.oid = k.conrelid where c.relnamespace = 'public'::regnamespace and k.contype in ('p','u','f','c','x') order by 1, 2`)).map((r) => [r.relname, r.conname, r.t, r.m]) };
  blocks.buckets = { head: "exp_buckets(id, is_public, size_limit, mime)", types: ["text", "boolean", "bigint", "text"], rows: (await q(`select id::text, public, file_size_limit, coalesce(allowed_mime_types::text, '') as mime from storage.buckets where id in ('product-images', 'style-photos', 'wardrobe-photos') order by 1`)).map((r) => [r.id, r.public, r.file_size_limit === null ? null : Number(r.file_size_limit), r.mime]) };
  blocks.storage_policies = { head: "exp_storage_policies(name, cmd, roles, qual_md5, check_md5)", types: Array(5).fill("text"), rows: (await q(`select p.policyname, p.cmd, p.roles::text as roles, ${NORM("coalesce(p.qual, '')")} as qm, ${NORM("coalesce(p.with_check, '')")} as cm from pg_policies p where p.schemaname = 'storage' and p.tablename = 'objects' and (coalesce(p.qual, '') || coalesce(p.with_check, '')) ~ '(product-images|style-photos|wardrobe-photos)' order by 1`)).map((r) => [r.policyname, r.cmd, r.roles, r.qm, r.cm]) };
  blocks.view = { head: "exp_view(name, def_md5, opts)", types: Array(3).fill("text"), rows: (await q(`select c.relname, ${NORM("pg_get_viewdef(c.oid)")} as m, coalesce(array_to_string(c.reloptions, ','), '') as o from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'v' order by 1`)).map((r) => [r.relname, r.m, r.o]) };
  blocks.table_grants = { head: "exp_table_grants(tbl, grantee, privs)", types: Array(3).fill("text"), rows: (await q(`select c.relname, r.g, coalesce(string_agg(pv.p, ',' order by pv.p) filter (where has_table_privilege(r.g, c.oid, pv.p)), '') as privs
    from pg_class c cross join (values ('anon'), ('authenticated')) r(g) cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) pv(p)
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p','v') group by c.relname, r.g, c.oid order by 1, 2`)).map((r) => [r.relname, r.g, r.privs]) };
  blocks.column_grants = { head: "exp_column_grants(tbl, col, grantee, priv)", types: Array(4).fill("text"), rows: (await q(`select c.relname, a.attname, case x.grantee when 0 then 'public' else (select rolname::text from pg_roles where oid = x.grantee) end as g, x.privilege_type::text as p
    from pg_attribute a join pg_class c on c.oid = a.attrelid cross join lateral aclexplode(a.attacl) x
    where c.relnamespace = 'public'::regnamespace and a.attnum > 0 and not a.attisdropped and a.attacl is not null and (x.grantee = 0 or (select rolname from pg_roles where oid = x.grantee) in ('anon', 'authenticated')) order by 1, 2, 3, 4`)).map((r) => [r.relname, r.attname, r.g, r.p]) };
  const major = Math.floor(Number((await q(`select current_setting('server_version_num') as v`))[0].v) / 10000);
  await db.close();
  return { blocks, major };
}

export function render(template, { blocks, major }) {
  let out = template.replace(/meta\(expected_pg_major\) as \(values \((?:\d+|@@PGMAJOR@@)\)\)/, `meta(expected_pg_major) as (values (${major}))`);
  for (const [name, b] of Object.entries(blocks)) {
    const re = new RegExp(`(-- @@BEGIN ${name}\\n)[\\s\\S]*?(-- @@END ${name}\\n)`);
    const rows = b.rows.map((r) => "  (" + r.map((v, i) => lit(v, b.types[i])).join(", ") + ")").join(",\n");
    out = out.replace(re, `$1${b.head} as (values\n${rows}),\n$2`);
  }
  return out;
}

if (process.argv[1] && process.argv[1].endsWith("gen-drift-expectations.mjs")) {
  const cur = readFileSync(FILE, "utf8");
  const next = render(cur, await generate());
  if (process.argv.includes("--check")) {
    if (next !== cur) { console.error("PRODUCTION_DRIFT_AUDIT.sql expectations are stale: run node scripts/gen-drift-expectations.mjs"); process.exit(1); }
    console.log("drift-audit expectations are up to date");
  } else {
    writeFileSync(FILE, next);
    console.log("rewrote", FILE);
  }
}
