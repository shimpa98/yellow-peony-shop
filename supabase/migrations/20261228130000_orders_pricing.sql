-- Заказы: идемпотентность (request_id), статус согласования цены
-- и транзакционное создание заказа через create_order().
-- Применять ДО деплоя edge-функции place-order.

alter table "public"."orders"
  add column if not exists request_id uuid,
  add column if not exists has_unpriced_items boolean not null default false,
  add column if not exists unpriced_items_count integer not null default 0,
  add column if not exists pricing_status text not null default 'confirmed',
  add column if not exists currency text not null default 'BYN';

create unique index if not exists orders_user_request_id_key
  on "public"."orders" (user_id, request_id)
  where request_id is not null;

-- Цена товара по выбранному варианту (зеркало src/lib/product.js фронта:
-- метки вариантов «р9/с1/с2» берутся из названия, если их столько же,
-- сколько цен без подписей; без выбора — min из цен).
create or replace function public.product_price(p products, p_option text)
returns numeric(10,2)
language plpgsql stable
as $$
declare
  n integer;
  i integer;
  v_opt jsonb;
  v_lbl text;
  v_labels text[] := '{}';
  v_prices numeric(10,2)[] := '{}';
  v_tokens text[] := '{}';
  v_all_unlabeled boolean := true;
  v_price numeric(10,2);
begin
  if jsonb_typeof(p.price_options) <> 'array' or jsonb_array_length(p.price_options) = 0 then
    return p.price;
  end if;

  n := jsonb_array_length(p.price_options);

  v_tokens := array(
    select m[1]
      from regexp_matches(coalesce(p.name, ''),
                          '(?:^|[\s,(])((?:[cс]\d+|р9|окс))(?=$|[\s,),])', 'gi') m
  );

  for i in 1..n loop
    v_opt := p.price_options -> (i - 1);

    if nullif(btrim(coalesce(v_opt ->> 'label', '')), '') is not null
       or nullif(btrim(coalesce(v_opt ->> 'name', '')), '') is not null
       or (nullif(btrim(coalesce(v_opt ->> 'option', '')), '') is not null
           and coalesce(v_opt ->> 'option', '') <> 'default') then
      v_all_unlabeled := false;
    end if;

    v_lbl := coalesce(
      nullif(btrim(coalesce(v_opt ->> 'label', '')), ''),
      nullif(btrim(coalesce(v_opt ->> 'name', '')), ''),
      nullif(btrim(coalesce(v_opt ->> 'option', '')), '')
    );

    v_labels := v_labels || array[v_lbl];
    v_prices := v_prices || array[(
      case when jsonb_typeof(v_opt -> 'price') = 'number'
           then (v_opt ->> 'price')::numeric(10,2)
      end)];
  end loop;

  -- вариант, выбранный покупателем (среди вариантов с ценой, как на клиенте)
  if p_option is not null then
    for i in 1..n loop
      if v_prices[i] is not null then
        if (case when v_all_unlabeled and cardinality(v_tokens) = n
                 then v_tokens[i]
                 else v_labels[i]
            end) = p_option then
          return v_prices[i];
        end if;
      end if;
    end loop;
  end if;

  if p.price is not null then
    return p.price;
  end if;

  v_price := null;
  for i in 1..n loop
    if v_prices[i] is not null and (v_price is null or v_prices[i] < v_price) then
      v_price := v_prices[i];
    end if;
  end loop;
  return v_price;
end;
$$;

-- Создание заказа одной транзакцией: идемпотентность → проверка товаров →
-- расчёт цен → вставка заказа → очистка корзины. Любая ошибка откатывает всё.
-- Вызывается только из edge-функции place-order (там проверяется подпись
-- Telegram initData); прямой вызов анонимам запрещён.
create or replace function public.create_order(
  p_user_id bigint,
  p_request_id uuid,
  p_items jsonb,
  p_delivery_address text default null,
  p_phone text default null,
  p_comment text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.orders;
  v_row jsonb;
  v_product public.products;
  v_order_id uuid;
  v_qty integer;
  v_opt text;
  v_price numeric(10,2);
  v_total numeric(10,2) := 0;
  v_unpriced integer := 0;
  v_items jsonb := '[]'::jsonb;
begin
  if p_user_id is null or p_request_id is null then
    raise exception 'user_id и request_id обязательны';
  end if;
  if jsonb_typeof(p_items) <> 'array' then
    raise exception 'Некорректная корзина';
  end if;
  if jsonb_array_length(p_items) = 0 then
    raise exception 'Корзина пуста';
  end if;
  if jsonb_array_length(p_items) > 100 then
    raise exception 'Слишком много позиций';
  end if;

  -- идемпотентность: повтор с тем же request_id возвращает существующий заказ
  select * into v_existing
    from public.orders
   where user_id = p_user_id and request_id = p_request_id
   limit 1;
  if v_existing.id is not null then
    return jsonb_build_object(
      'duplicate', true,
      'order_id', v_existing.id,
      'total', v_existing.total,
      'unpriced_count', v_existing.unpriced_items_count
    );
  end if;

  for v_row in select * from jsonb_array_elements(p_items) loop
    v_qty := greatest(1, least(99, coalesce(nullif(v_row ->> 'quantity', '')::int, 1)));
    v_opt := nullif(btrim(coalesce(v_row ->> 'price_option', '')), '');
    if v_opt = 'default' then
      v_opt := null;
    end if;

    select * into v_product
      from public.products
     where id = (v_row ->> 'product_id')::uuid;
    if not found then
      raise exception 'Товар не найден: %', v_row ->> 'product_id';
    end if;
    if v_product.in_stock is distinct from true
       or v_product.is_available_for_order is distinct from true then
      raise exception '«%» сейчас недоступен для заказа', v_product.name;
    end if;

    v_price := public.product_price(v_product, v_opt);

    v_items := v_items || jsonb_build_object(
      'product_id', v_product.id,
      'name', v_product.name,
      'quantity', v_qty,
      'price', v_price,
      'price_option', v_opt
    );

    if v_price is not null then
      v_total := v_total + v_price * v_qty;
    else
      v_unpriced := v_unpriced + 1;
    end if;
  end loop;

  insert into public.orders (
    user_id, request_id, items, total,
    delivery_address, phone, comment, status,
    has_unpriced_items, unpriced_items_count, pricing_status, currency
  ) values (
    p_user_id, p_request_id, v_items, v_total,
    nullif(btrim(coalesce(p_delivery_address, '')), ''),
    nullif(btrim(coalesce(p_phone, '')), ''),
    nullif(btrim(coalesce(p_comment, '')), ''),
    'new',
    v_unpriced > 0,
    v_unpriced,
    case when v_unpriced > 0 then 'pending_confirmation' else 'confirmed' end,
    'BYN'
  ) returning id into v_order_id;

  delete from public.cart where user_id = p_user_id;

  return jsonb_build_object(
    'duplicate', false,
    'order_id', v_order_id,
    'total', v_total,
    'unpriced_count', v_unpriced
  );
end;
$$;

-- execute по умолчанию есть у PUBLIC — отбираем, вызов только из edge-функции
revoke execute on function public.create_order(bigint, uuid, jsonb, text, text, text) from public, anon, authenticated;
revoke execute on function public.product_price(products, text) from public, anon, authenticated;
