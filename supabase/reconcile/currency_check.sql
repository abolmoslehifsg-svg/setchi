-- READ-ONLY diagnostic: finds orders whose amounts look partially converted between toman and rial
-- (e.g. an earlier migration converted `orders` but not its child tables). Changes nothing.
-- For a consistent order: orders.subtotal = sum(seller_orders.items_subtotal) = sum(order_items.line_total)
-- and orders.grand_total = subtotal + shipping_total - discount_total.
-- A ratio of 10 (or 0.1) in a mismatch row is the signature of a missing / duplicated x10.
select
  o.id, o.currency, o.created_at,
  o.subtotal                                  as order_subtotal,
  coalesce(so.items, 0)                       as seller_orders_sum,
  coalesce(oi.items, 0)                       as order_items_sum,
  o.grand_total, o.subtotal + o.shipping_total - o.discount_total as expected_grand_total,
  case when coalesce(so.items, 0) > 0 then round(o.subtotal::numeric / so.items, 4) end as ratio_order_vs_sellers,
  case when coalesce(oi.items, 0) > 0 then round(o.subtotal::numeric / oi.items, 4) end as ratio_order_vs_items,
  (select coalesce(sum(p.amount), 0) from public.payments p where p.order_id = o.id and p.status = 'paid') as paid_sum
from public.orders o
left join (select order_id, sum(items_subtotal) as items from public.seller_orders group by order_id) so on so.order_id = o.id
left join (select order_id, sum(line_total) as items from public.order_items group by order_id) oi on oi.order_id = o.id
where (so.items is not null and o.subtotal <> so.items)
   or (oi.items is not null and o.subtotal <> oi.items)
   or o.grand_total <> o.subtotal + o.shipping_total - o.discount_total
order by o.created_at;
-- Which migrations this database has recorded (empty/missing table = applied before history existed):
-- select * from public.app_migrations order by applied_at;
