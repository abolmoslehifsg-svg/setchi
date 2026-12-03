"use client";

import { useEffect, useState } from "react";
import { loadTerms, removeTerm, upsertTerm } from "@/lib/cms/storage";
import { newId, slugify, type CmsTerm } from "@/lib/cms/types";

export default function CmsCategoriesPage() {
  const [terms, setTerms] = useState<CmsTerm[]>([]);
  const [name, setName] = useState("");
  const [taxonomy, setTaxonomy] = useState<"category" | "post_tag">("category");

  const refresh = () => setTerms(loadTerms());
  useEffect(() => {
    refresh();
  }, []);

  const add = () => {
    if (!name.trim()) return;
    const t: CmsTerm = {
      id: newId(taxonomy === "category" ? "cat" : "tag"),
      name: name.trim(),
      slug: slugify(name),
      taxonomy,
      count: 0,
      parentId: null,
    };
    upsertTerm(t);
    setName("");
    refresh();
  };

  const cats = terms.filter((t) => t.taxonomy === "category");
  const tags = terms.filter((t) => t.taxonomy === "post_tag");

  return (
    <div className="max-w-3xl" dir="rtl">
      <h1 className="text-2xl font-bold mb-1">دسته‌ها و برچسب‌ها</h1>
      <p className="text-sm text-[var(--secondary)] mb-6">Categories / Tags</p>

      <div className="mb-6 flex flex-wrap gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
        <select
          className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-2 text-sm"
          value={taxonomy}
          onChange={(e) => setTaxonomy(e.target.value as "category" | "post_tag")}
        >
          <option value="category">دسته</option>
          <option value="post_tag">برچسب</option>
        </select>
        <input
          className="min-w-[12rem] flex-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
          placeholder="نام جدید"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
        />
        <button type="button" onClick={add} className="btn btn-cta px-4 py-2 text-sm">
          افزودن
        </button>
      </div>

      <Section title="دسته‌ها" items={cats} onDelete={(id) => { removeTerm(id); refresh(); }} />
      <Section title="برچسب‌ها" items={tags} onDelete={(id) => { removeTerm(id); refresh(); }} />
    </div>
  );
}

function Section({
  title,
  items,
  onDelete,
}: {
  title: string;
  items: CmsTerm[];
  onDelete: (id: string) => void;
}) {
  return (
    <section className="mb-8">
      <h2 className="font-semibold mb-3">{title}</h2>
      {items.length === 0 ? (
        <p className="text-sm text-[var(--secondary)]">خالی</p>
      ) : (
        <table className="w-full text-sm border border-[var(--border)] rounded-xl overflow-hidden">
          <thead className="bg-[var(--muted)] text-right">
            <tr>
              <th className="p-2 font-medium">نام</th>
              <th className="p-2 font-medium" dir="ltr">slug</th>
              <th className="p-2 font-medium">تعداد</th>
              <th className="p-2" />
            </tr>
          </thead>
          <tbody>
            {items.map((t) => (
              <tr key={t.id} className="border-t border-[var(--border)]">
                <td className="p-2">{t.name}</td>
                <td className="p-2 font-mono text-xs" dir="ltr">{t.slug}</td>
                <td className="p-2 tabular-nums">{t.count}</td>
                <td className="p-2 text-left">
                  <button type="button" className="text-red-600 text-xs" onClick={() => onDelete(t.id)}>
                    حذف
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
