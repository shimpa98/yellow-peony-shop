export type TelegramUser = {
  id: number;
  username?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  photo_url?: string | null;
};

const enc = new TextEncoder();

// Проверка initData по документации Telegram:
// secret = HMAC("WebAppData", bot_token); hash == HMAC(secret, data_check_string)
export async function verifyInitData(
  initData: string,
  botToken: string,
  maxAgeSec = 86400,
): Promise<TelegramUser> {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash") ?? "";
  params.delete("hash");
  const dataCheckString = [...params.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  const secretKey = await crypto.subtle.importKey(
    "raw",
    enc.encode("WebAppData"),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const secret = await crypto.subtle.sign("HMAC", secretKey, enc.encode(botToken));
  const signKey = await crypto.subtle.importKey(
    "raw",
    secret,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const calc = await crypto.subtle.sign("HMAC", signKey, enc.encode(dataCheckString));
  const hex = [...new Uint8Array(calc)].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (hex !== hash) throw new Error("bad signature");

  const authDate = Number(params.get("auth_date") ?? 0);
  if (!authDate || Date.now() / 1000 - authDate > maxAgeSec) {
    throw new Error("expired initData");
  }

  const user = JSON.parse(params.get("user") ?? "null");
  if (!user?.id) throw new Error("no user");
  return {
    id: Number(user.id),
    username: user.username ?? null,
    first_name: user.first_name ?? null,
    last_name: user.last_name ?? null,
    photo_url: user.photo_url ?? null,
  };
}

function unsignedUser(body: Record<string, unknown>): TelegramUser {
  const raw = body.user && typeof body.user === "object" && !Array.isArray(body.user)
    ? body.user as Record<string, unknown>
    : body;
  const id = Number(raw.id ?? body.user_id);
  return {
    id,
    username: typeof raw.username === "string" ? raw.username : null,
    first_name: typeof raw.first_name === "string" ? raw.first_name : null,
    last_name: typeof raw.last_name === "string" ? raw.last_name : null,
    photo_url: typeof raw.photo_url === "string" ? raw.photo_url : null,
  };
}

// Покупатель определяется только из проверенных данных Telegram.
// ALLOW_UNSIGNED=true допускается лишь локально, без подписи initData.
export async function resolveTelegramUser(
  body: Record<string, unknown>,
): Promise<TelegramUser> {
  const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (typeof body.init_data === "string" && body.init_data.length > 0) {
    if (!botToken) throw new Error("Функция не настроена (TELEGRAM_BOT_TOKEN)");
    const user = await verifyInitData(body.init_data, botToken);
    if (!Number.isSafeInteger(user.id) || user.id <= 0) throw new Error("no user");
    return user;
  }
  if (Deno.env.get("ALLOW_UNSIGNED") === "true") {
    const user = unsignedUser(body);
    if (!Number.isSafeInteger(user.id) || user.id <= 0) throw new Error("unauthorized");
    return user;
  }
  throw new Error("unauthorized");
}

export function telegramAuthStatus(msg: string) {
  if (msg.includes("TELEGRAM_BOT_TOKEN")) return 503;
  if (
    msg.includes("signature") || msg.includes("expired") || msg.includes("no user") ||
    msg.includes("unauthorized")
  ) {
    return 401;
  }
  return 500;
}

export function telegramAuthMessage(msg: string) {
  if (msg.includes("TELEGRAM_BOT_TOKEN")) {
    return "Функция не настроена (TELEGRAM_BOT_TOKEN)";
  }
  if (msg.includes("unauthorized") || msg.includes("signature") || msg.includes("expired") || msg.includes("no user")) {
    return "Откройте магазин через меню бота";
  }
  return msg;
}
