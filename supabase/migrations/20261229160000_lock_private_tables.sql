-- Закрыть прямой доступ клиента к личным таблицам.
-- Каталог остаётся публичным только на чтение.
-- Запись и чтение users/cart/favorites/orders идут через edge-функции
-- с service role: shop, admin, place-order.

alter table public.users enable row level security;
alter table public.cart enable row level security;
alter table public.favorites enable row level security;
alter table public.orders enable row level security;
alter table public.products enable row level security;
alter table public.categories enable row level security;

drop policy if exists "cart_all" on public.cart;
drop policy if exists "favorites_all" on public.favorites;
drop policy if exists "orders_insert" on public.orders;
drop policy if exists "orders_read" on public.orders;
drop policy if exists "users_insert" on public.users;
drop policy if exists "users_read" on public.users;
drop policy if exists "users_update" on public.users;
drop policy if exists "categories_read" on public.categories;
drop policy if exists "products_read" on public.products;

create policy "categories_read" on public.categories
  for select to anon, authenticated
  using (true);

create policy "products_read" on public.products
  for select to anon, authenticated
  using (true);

revoke all on table public.users from anon, authenticated;
revoke all on table public.cart from anon, authenticated;
revoke all on table public.favorites from anon, authenticated;
revoke all on table public.orders from anon, authenticated;

revoke insert, update, delete, truncate, references, trigger
  on table public.products from anon, authenticated;
revoke insert, update, delete, truncate, references, trigger
  on table public.categories from anon, authenticated;

grant select on table public.products to anon, authenticated;
grant select on table public.categories to anon, authenticated;

revoke execute on function public.create_order(bigint, uuid, jsonb, text, text, text)
  from public, anon, authenticated;
revoke execute on function public.product_price(products, text)
  from public, anon, authenticated;
