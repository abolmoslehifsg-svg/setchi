-- Keep the category options expected by the admin UI and sample catalog available in production.
-- Safe to re-run; existing category IDs and references are preserved.
insert into public.categories (slug, name_fa, sort_order) values
  ('oversized-tshirt', 'تی‌شرت اورسایز', 1),
  ('hoodie', 'هودی', 2),
  ('cargo-pants', 'شلوار کارگو', 3),
  ('jacket', 'کاپشن', 4),
  ('sneakers', 'اسنیکرز', 5),
  ('accessories', 'اکسسوری', 6)
on conflict (slug) do update
set name_fa = excluded.name_fa,
    sort_order = excluded.sort_order;
