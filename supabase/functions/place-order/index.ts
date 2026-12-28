// Edge Function: place-order
// Тонкая обёртка: проверяет подпись Telegram initData и вызывает
// Postgres-функцию create_order() — валидация товаров, расчёт цен,
// вставка заказа и очистка корзины выполняются ОДНОЙ транзакцией в БД.
// Клиентский фолбэк отсутствует: при недоступности функции корзина
// сохраняется, покупателю показывается ошибка.
//
// Канонический источник — репозиторий магазина (supabase/functions);
// эта копия служит для локального запуска (supabase functions serve).
// Секреты: TELEGRAM_BOT_TOKEN (обязательно), ALLOW_UNSIGNED=true
// (только для локальной разработки без подписи initData).

import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: CORS });

const enc = new TextEncoder();

// Проверка initData по документации Telegram:
// secret = HMAC("WebAppData", bot_token); hash == HMAC(secret, data_check_string)
async function verifyInitData(initData: string, botToken: string, maxAgeSec = 86400) {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash") ?? "";
  params.delete("hash");
  const dataCheckString = [...params.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  const secretKey = await crypto.subtle.importKey(
    "raw", enc.encode("WebAppData"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const secret = await crypto.subtle.sign("HMAC", secretKey, enc.encode(botToken));
  const signKey = await crypto.subtle.importKey(
    "raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const calc = await crypto.subtle.sign("HMAC", signKey, enc.encode(dataCheckString));
  const hex = [...new Uint8Array(calc)].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (hex !== hash) throw new Error("bad signature");

  const authDate = Number(params.get("auth_date") ?? 0);
  if (!authDate || Date.now() / 1000 - authDate > maxAgeSec) throw new Error("expired initData");

  const user = JSON.parse(params.get("user") ?? "null");
  if (!user?.id) throw new Error("no user");
  return user as { id: number };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only", code: "validation" }, 405);

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return json({ error: "Некорректный запрос", code: "validation" }, 400);
    }

    // Покупатель определяется ИЗ ПРОВЕРЕННЫХ данных Telegram,
    // никогда из тела запроса
    let userId: number;
    const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
    if (typeof body.init_data === "string" && body.init_data.length > 0) {
      if (!botToken) {
        return json({ error: "Функция не настроена (TELEGRAM_BOT_TOKEN)", code: "server" }, 503);
      }
      const user = await verifyInitData(body.init_data, botToken);
      userId = Number(user.id);
    } else if (Deno.env.get("ALLOW_UNSIGNED") === "true") {
      userId = Number(body.user_id); // только локальная разработка
    } else {
      return json({ error: "Откройте магазин через меню бота", code: "unauthorized" }, 401);
    }
    if (!Number.isSafeInteger(userId) || userId <= 0) {
      return json({ error: "Откройте магазин через меню бота", code: "unauthorized" }, 401);
    }

    const requestId = typeof body.request_id === "string" ? body.request_id : "";
    if (!/^[0-9a-f-]{16,64}$/i.test(requestId)) {
      return json({ error: "request_id обязателен", code: "validation" }, 400);
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data, error } = await supabase.rpc("create_order", {
      p_user_id: userId,
      p_request_id: requestId,
      p_items: Array.isArray(body.items) ? body.items : [],
      p_delivery_address: typeof body.delivery_address === "string" ? body.delivery_address : null,
      p_phone: typeof body.phone === "string" ? body.phone : null,
      p_comment: typeof body.comment === "string" ? body.comment : null,
    });
    if (error) return json({ error: error.message, code: "validation" }, 400);

    return json({ ok: true, ...(data as Record<string, unknown>) });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("signature") || msg.includes("expired") || msg.includes("no user")) {
      return json({ error: "Сессия устарела — закройте магазин и откройте заново из бота", code: "unauthorized" }, 401);
    }
    return json({ error: msg, code: "server" }, 500);
  }
});
