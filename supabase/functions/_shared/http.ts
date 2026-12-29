export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: CORS });

export function optionsResponse() {
  return new Response("ok", { headers: CORS });
}

export async function readJson(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  return body as Record<string, unknown>;
}

export function serviceClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Функция не настроена (SUPABASE_SERVICE_ROLE_KEY)");
  return { url, key };
}

export function isAuthError(msg: string) {
  return msg.includes("signature") || msg.includes("expired") ||
    msg.includes("no user") || msg.includes("unauthorized");
}
