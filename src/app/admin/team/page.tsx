"use client";

import { PasswordField } from "@/components/PasswordField";
import { useEffect, useState } from "react";
import {
  addAdmin,
  isOwner,
  listAdmins,
  removeAdmin,
  setOwnerPassword,
  updateAdminPassword,
  type AdminAccount,
} from "@/lib/admin-auth";
import { ADMIN_CONFIG } from "@/lib/admin-config";
import { adminAuthMode } from "@/lib/admin-auth";
import { listTeam, setUserRole, type LiveClient, type TeamRow } from "@/lib/admin-live-client";
import { getSupabase } from "@/lib/supabase/client";

function LocalTeamPage() {
  const [ownerOk, setOwnerOk] = useState(false);
  const [admins, setAdmins] = useState<AdminAccount[]>([]);
  const [user, setUser] = useState("");
  const [pass, setPass] = useState("");
  const [ownerPass, setOwnerPass] = useState("");
  const [msg, setMsg] = useState("");

  const refresh = () => setAdmins(listAdmins());

  useEffect(() => {
    setOwnerOk(isOwner());
    refresh();
  }, []);

  const flash = (t: string) => {
    setMsg(t);
    setTimeout(() => setMsg(""), 2500);
  };

  if (!ownerOk) {
    return (
      <div className="text-right" dir="rtl">
        <h1 className="text-2xl font-bold">تیم</h1>
        <p className="mt-3 text-sm text-[var(--secondary)]">
          فقط <strong>مالک</strong> می‌تواند ادمین اضافه یا حذف کند.
        </p>
      </div>
    );
  }

  return (
    <div className="text-right max-w-2xl" dir="rtl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">تیم و دسترسی</h1>
        <p className="mt-1 text-sm text-[var(--secondary)]">
          مالک: @{ADMIN_CONFIG.ownerUsername} — فقط شما ادمین جدید می‌سازید.
        </p>
        {msg && <p className="mt-2 text-sm text-[var(--success)]">{msg}</p>}
      </div>

      <section className="mb-6 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
        <h2 className="font-bold mb-3">تغییر رمز مالک</h2>
        <div className="flex flex-col sm:flex-row gap-2">
          <PasswordField
            
            value={ownerPass}
            onChange={(e) => setOwnerPass(e.target.value)}
            placeholder="رمز جدید (حداقل ۶)"
            wrapperClassName="flex-1"
            className="w-full rounded-xl border border-[var(--border)] px-3 py-2 text-sm bg-white"
            dir="ltr"
          />
          <button
            type="button"
            className="rounded-full bg-[var(--foreground)] px-5 py-2.5 text-sm text-[var(--background)]"
            onClick={async () => {
              const r = await setOwnerPassword(ownerPass);
              if (!r.ok) flash(r.error || "خطا");
              else {
                setOwnerPass("");
                flash("رمز مالک ذخیره شد");
              }
            }}
          >
            ذخیره رمز
          </button>
        </div>
        <p className="mt-2 text-[11px] text-[var(--secondary)]">
          به‌صورت هش‌شده روی همین مرورگر ذخیره می‌شود. احراز هویت سمت‌مرورگر مرز امنیتی واقعی نیست؛ برای امنیت واقعی به Supabase Auth مهاجرت کنید.
        </p>
      </section>

      <section className="mb-6 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
        <h2 className="font-bold mb-3">افزودن ادمین</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          <input
            value={user}
            onChange={(e) => setUser(e.target.value)}
            placeholder="نام کاربری"
            className="rounded-xl border border-[var(--border)] px-3 py-2 text-sm bg-white"
            dir="ltr"
          />
          <PasswordField
            
            value={pass}
            onChange={(e) => setPass(e.target.value)}
            placeholder="رمز (حداقل ۶)"
            className="w-full rounded-xl border border-[var(--border)] px-3 py-2 text-sm bg-white"
            dir="ltr"
          />
        </div>
        <button
          type="button"
          className="mt-3 rounded-full bg-[var(--foreground)] px-5 py-2.5 text-sm text-[var(--background)]"
          onClick={async () => {
            const r = await addAdmin(user, pass);
            if (!r.ok) flash(r.error || "خطا");
            else {
              setUser("");
              setPass("");
              refresh();
              flash("ادمین اضافه شد");
            }
          }}
        >
          افزودن
        </button>
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border)]">
          <h2 className="font-bold">ادمین‌ها ({admins.length})</h2>
        </div>
        {admins.length === 0 ? (
          <p className="p-4 text-sm text-[var(--secondary)]">هنوز ادمینی نیست.</p>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {admins.map((a) => (
              <li
                key={a.username}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
              >
                <div>
                  <div className="font-medium" dir="ltr">
                    @{a.username}
                  </div>
                  <div className="text-xs text-[var(--secondary)]">نقش: ادمین</div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="rounded-full border border-[var(--border)] px-3 py-1.5 text-xs"
                    onClick={async () => {
                      const np = prompt("رمز جدید ادمین (حداقل ۶):");
                      if (!np) return;
                      const r = await updateAdminPassword(a.username, np);
                      flash(r.ok ? "رمز عوض شد" : r.error || "خطا");
                    }}
                  >
                    رمز
                  </button>
                  <button
                    type="button"
                    className="rounded-full border border-[var(--danger)] text-[var(--danger)] px-3 py-1.5 text-xs"
                    onClick={() => {
                      if (!confirm(`حذف @${a.username}؟`)) return;
                      removeAdmin(a.username);
                      refresh();
                      flash("حذف شد");
                    }}
                  >
                    حذف
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const ROLE_FA: Record<string, string> = { super_admin: "مالک (owner)", admin: "ادمین", support_agent: "پشتیبان", logistics_manager: "مسئول لجستیک", customer: "کاربر عادی" };

/** Supabase mode: the team is the set of profiles with an admin-type role; role changes are owner-only RPCs. */
function SupabaseTeamPage() {
  const [rows, setRows] = useState<TeamRow[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState("admin");
  const [busy, setBusy] = useState(false);
  const client = () => getSupabase() as unknown as LiveClient | null;

  const load = async () => {
    setState("loading");
    const r = await listTeam(client());
    if (r.ok) { setRows(r.data); setState("ready"); setError(""); } else { setState("error"); setError(r.message); }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, []);

  const change = async (id: string, to: string) => {
    setBusy(true); setMsg("");
    const r = await setUserRole(client(), id, to);
    setBusy(false);
    if (r.ok) { setMsg(`نقش به «${ROLE_FA[to] ?? to}» تغییر کرد (ثبت‌شده در دیتابیس).`); await load(); }
    else setMsg(`انجام نشد: ${r.message}`);
  };

  return (
    <div className="px-4 sm:px-6 py-8 max-w-3xl text-right" dir="rtl">
      <h1 className="text-2xl font-bold">تیم</h1>
      <p className="mt-1 text-sm text-[var(--secondary)]">نقش‌ها در دیتابیس (profiles) نگه‌داری می‌شوند. فقط مالک (super_admin) می‌تواند نقش بدهد یا بگیرد؛ مالک و فروشندگان از اینجا قابل تغییر نیستند. ارتقا به مالک فقط با SQL انجام می‌شود.</p>
      {msg && <p role="status" className="mt-3 text-sm">{msg}</p>}
      {state === "loading" && <p role="status" className="mt-6 text-sm text-[var(--secondary)]">در حال دریافت…</p>}
      {state === "error" && <p role="alert" className="mt-6 text-sm">دریافت تیم ناموفق بود: {error} <button type="button" className="underline" onClick={() => void load()}>تلاش دوباره</button></p>}
      {state === "ready" && (
        <ul className="mt-6 space-y-2">
          {rows.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 text-sm">
              <span className="font-medium">{m.display_name || m.email || m.id.slice(0, 8)} <span className="text-xs text-[var(--secondary)]" dir="ltr">{m.email}</span></span>
              <span className="flex items-center gap-2">
                <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-xs">{ROLE_FA[m.role] ?? m.role}{m.is_banned ? " · مسدود" : ""}</span>
                {m.role !== "super_admin" && (
                  <button type="button" disabled={busy} className="rounded-full border border-[var(--border)] px-3 py-1 text-xs disabled:opacity-50" onClick={() => void change(m.id, "customer")}>حذف از تیم</button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <section className="mt-8 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
        <h2 className="font-bold">افزودن یا تغییر نقش</h2>
        <p className="mt-1 text-xs text-[var(--secondary)]">شناسهٔ کاربر (UUID) را از Supabase → Authentication → Users کپی کن.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input dir="ltr" value={userId} onChange={(e) => setUserId(e.target.value.trim())} placeholder="user uuid" className="min-w-[16rem] flex-1 rounded-lg border border-[var(--border)] bg-transparent px-3 py-2 text-sm" />
          <select value={role} onChange={(e) => setRole(e.target.value)} className="rounded-lg border border-[var(--border)] bg-transparent px-3 py-2 text-sm">
            {["admin", "support_agent", "logistics_manager"].map((r) => <option key={r} value={r}>{ROLE_FA[r]}</option>)}
          </select>
          <button type="button" disabled={busy || !/^[0-9a-f-]{36}$/i.test(userId)} onClick={() => void change(userId, role)} className="rounded-full bg-[var(--foreground)] px-4 py-2 text-sm text-[var(--background)] disabled:opacity-50">اعمال</button>
        </div>
      </section>
    </div>
  );
}

export default function AdminTeamPage() {
  return adminAuthMode() === "supabase" ? <SupabaseTeamPage /> : <LocalTeamPage />;
}
