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
import { json, optionsResponse, readJson } from "../_shared/http.ts";
import {
  resolveTelegramUser,
  telegramAuthMessage,
  telegramAuthStatus,
} from "../_shared/telegram.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return optionsResponse();
  if (req.method !== "POST") return json({ error: "POST only", code: "validation" }, 405);

  try {
    const body = await readJson(req);
    if (!body) return json({ error: "Некорректный запрос", code: "validation" }, 400);

    let userId: number;
    try {
      userId = (await resolveTelegramUser(body)).id;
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
    return json({ error: msg, code: "server" }, 500);
  }
});
