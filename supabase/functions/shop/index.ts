// Edge Function: shop
// Личные операции покупателя: профиль, корзина, избранное, свои заказы.
// user_id берётся только из проверенной подписи Telegram initData.

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { json, optionsResponse, readJson } from "../_shared/http.ts";
import {
  resolveTelegramUser,
  telegramAuthMessage,
  telegramAuthStatus,
  type TelegramUser,
} from "../_shared/telegram.ts";

const PHONE_RE = /^[+0-9()\-\s]{5,32}$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function adminClient() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
}

function asUuid(value: unknown) {
  return typeof value === "string" && UUID_RE.test(value) ? value : null;
}

function asQty(value: unknown) {
  const n = Number(value);
  if (!Number.isInteger(n)) return null;
  return Math.max(1, Math.min(99, n));
}

function asPhone(value: unknown) {
  if (typeof value !== "string") return null;
  const phone = value.trim();
  if (!phone) return "";
  if (!PHONE_RE.test(phone)) return null;
  return phone;
}

async function ensureUser(supabase: SupabaseClient, user: TelegramUser) {
  const { data: existing, error: readError } = await supabase
    .from("users")
    .select("*")
    .eq("telegram_id", user.id)
    .maybeSingle();
  if (readError) throw new Error(readError.message);

  const { data, error } = await supabase
    .from("users")
    .upsert(
      {
        telegram_id: user.id,
        username: user.username ?? existing?.username ?? null,
        first_name: user.first_name ?? existing?.first_name ?? null,
        last_name: user.last_name ?? existing?.last_name ?? null,
        photo_url: user.photo_url ?? existing?.photo_url ?? null,
      },
      { onConflict: "telegram_id" },
    )
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data;
}

async function loadState(supabase: SupabaseClient, userId: number) {
  const [profile, cart, favorites, orders] = await Promise.all([
    supabase.from("users").select("*").eq("telegram_id", userId).maybeSingle(),
    supabase.from("cart").select("*, products(*)").eq("user_id", userId),
    supabase.from("favorites").select("product_id, products(*)").eq("user_id", userId),
    supabase.from("orders").select("*").eq("user_id", userId).order("created_at", {
      ascending: false,
    }),
  ]);
  for (const part of [profile, cart, favorites, orders]) {
    if (part.error) throw new Error(part.error.message);
  }
  return {
    user: profile.data,
    cart: cart.data ?? [],
    favorites: (favorites.data ?? []).map((row) => row.products).filter(Boolean),
    orders: orders.data ?? [],
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return optionsResponse();
  if (req.method !== "POST") return json({ error: "POST only", code: "validation" }, 405);

  try {
    const body = await readJson(req);
    if (!body) return json({ error: "Некорректный запрос", code: "validation" }, 400);

    let user: TelegramUser;
    try {
      user = await resolveTelegramUser(body);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const status = telegramAuthStatus(msg);
      return json({
        error: status === 401
          ? "Сессия устарела — закройте магазин и откройте заново из бота"
          : telegramAuthMessage(msg),
        code: status === 503 ? "server" : "unauthorized",
      }, status);
    }

    const action = typeof body.action === "string" ? body.action : "";
    const supabase = adminClient();
    await ensureUser(supabase, user);

    if (action === "sync_user") {
      const profile = await ensureUser(supabase, user);
      return json({ ok: true, user: profile });
    }

    if (action === "get_state") {
      return json({ ok: true, ...(await loadState(supabase, user.id)) });
    }

    if (action === "cart_upsert") {
      const productId = asUuid(body.product_id);
      const quantity = asQty(body.quantity ?? 1);
      if (!productId || quantity == null) {
        return json({ error: "Некорректная позиция корзины", code: "validation" }, 400);
      }
      const { data: product, error: productError } = await supabase
        .from("products")
        .select("id, in_stock, is_available_for_order")
        .eq("id", productId)
        .maybeSingle();
      if (productError) throw new Error(productError.message);
      if (!product) return json({ error: "Товар не найден", code: "validation" }, 400);
      if (product.in_stock === false || product.is_available_for_order === false) {
        return json({ error: "Товар сейчас недоступен для заказа", code: "validation" }, 400);
      }
      const priceOption = typeof body.price_option === "string" && body.price_option.trim()
        ? body.price_option.trim()
        : null;
      const { error } = await supabase.from("cart").upsert(
        {
          user_id: user.id,
          product_id: productId,
          quantity,
          price_option: priceOption,
        },
        { onConflict: "user_id,product_id" },
      );
      if (error) throw new Error(error.message);
      return json({ ok: true, ...(await loadState(supabase, user.id)) });
    }

    if (action === "cart_update") {
      const productId = asUuid(body.product_id);
      const quantity = Number(body.quantity);
      if (!productId || !Number.isInteger(quantity)) {
        return json({ error: "Некорректная позиция корзины", code: "validation" }, 400);
      }
      if (quantity <= 0) {
        const { error } = await supabase.from("cart").delete()
          .eq("user_id", user.id)
          .eq("product_id", productId);
        if (error) throw new Error(error.message);
      } else {
        const qty = asQty(quantity);
        const { error } = await supabase.from("cart").update({ quantity: qty })
          .eq("user_id", user.id)
          .eq("product_id", productId);
        if (error) throw new Error(error.message);
      }
      return json({ ok: true, ...(await loadState(supabase, user.id)) });
    }

    if (action === "cart_remove") {
      const productId = asUuid(body.product_id);
      if (!productId) return json({ error: "Некорректная позиция корзины", code: "validation" }, 400);
      const { error } = await supabase.from("cart").delete()
        .eq("user_id", user.id)
        .eq("product_id", productId);
      if (error) throw new Error(error.message);
      return json({ ok: true, ...(await loadState(supabase, user.id)) });
    }

    if (action === "favorite_toggle") {
      const productId = asUuid(body.product_id);
      if (!productId) return json({ error: "Некорректный товар", code: "validation" }, 400);
      const { data: existing, error: readError } = await supabase
        .from("favorites")
        .select("product_id")
        .eq("user_id", user.id)
        .eq("product_id", productId)
        .maybeSingle();
      if (readError) throw new Error(readError.message);
      if (existing) {
        const { error } = await supabase.from("favorites").delete()
          .eq("user_id", user.id)
          .eq("product_id", productId);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await supabase.from("favorites").insert({
          user_id: user.id,
          product_id: productId,
        });
        if (error) throw new Error(error.message);
      }
      return json({
        ok: true,
        is_favorite: !existing,
        ...(await loadState(supabase, user.id)),
      });
    }

    if (action === "update_phone") {
      const phone = asPhone(body.phone);
      if (phone == null) return json({ error: "Некорректный телефон", code: "validation" }, 400);
      const { data, error } = await supabase
        .from("users")
        .update({ phone: phone || null })
        .eq("telegram_id", user.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return json({ ok: true, user: data });
    }

    return json({ error: "Неизвестное действие", code: "validation" }, 400);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return json({ error: msg, code: "server" }, 500);
  }
});
