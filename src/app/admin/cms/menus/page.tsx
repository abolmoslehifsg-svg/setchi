"use client";

import { useEffect, useState } from "react";
import { loadMenus, upsertMenu } from "@/lib/cms/storage";
import { newId, type CmsMenu, type CmsMenuItem } from "@/lib/cms/types";

export default function CmsMenusAdmin() {
  const [menus, setMenus] = useState<CmsMenu[]>([]);
  const [activeId, setActiveId] = useState<string>("");

  useEffect(() => {
    const m = loadMenus();
    setMenus(m);
    setActiveId(m[0]?.id || "");
  }, []);

  const active = menus.find((m) => m.id === activeId) || menus[0];

  const saveActive = (menu: CmsMenu) => {
    upsertMenu(menu);
    setMenus(loadMenus());
  };

  const updateItem = (itemId: string, patch: Partial<CmsMenuItem>) => {
    if (!active) return;
    saveActive({
      ...active,
      items: active.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)),
    });
  };

  const addItem = () => {
    if (!active) return;
    const item: CmsMenuItem = {
      id: newId("mi"),
      label: "آیتم جدید",
      href: "/",
      order: active.items.length,
      type: "custom",
    };
    saveActive({ ...active, items: [...active.items, item] });
  };

  const removeItem = (id: string) => {
    if (!active) return;
    saveActive({ ...active, items: active.items.filter((i) => i.id !== id) });
  };

  return (
    <div className="max-w-2xl" dir="rtl">
      <h1 className="mb-2 text-2xl font-bold">فهرست‌ها (منو)</h1>
      <p className="mb-6 text-sm text-[var(--secondary)]">مدیریت لینک‌های هدر/فوتر</p>

      <div className="mb-4 flex flex-wrap gap-2">
        {menus.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setActiveId(m.id)}
            className={`rounded-full px-4 py-1.5 text-sm ${
              m.id === active?.id
                ? "bg-[var(--foreground)] text-[var(--background)]"
                : "border border-[var(--border)]"
            }`}
          >
            {m.name}
          </button>
        ))}
      </div>

      {active && (
        <div className="space-y-3">
          {active.items
            .slice()
            .sort((a, b) => a.order - b.order)
            .map((it) => (
              <div
                key={it.id}
                className="flex flex-col gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 sm:flex-row"
              >
                <input
                  className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                  value={it.label}
                  onChange={(e) => updateItem(it.id, { label: e.target.value })}
                />
                <input
                  dir="ltr"
                  className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                  value={it.href}
                  onChange={(e) => updateItem(it.id, { href: e.target.value })}
                />
                <button
                  type="button"
                  className="text-sm text-red-600"
                  onClick={() => removeItem(it.id)}
                >
                  حذف
                </button>
              </div>
            ))}
          <button
            type="button"
            onClick={addItem}
            className="rounded-full border border-[var(--border)] px-4 py-2 text-sm hover:bg-[var(--muted)]"
          >
            + آیتم منو
          </button>
        </div>
      )}
    </div>
  );
}
