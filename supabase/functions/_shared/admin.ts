import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";

export type AdminUser = { id: string; email: string };

function parseAdminEmails() {
  return (Deno.env.get("ADMIN_EMAILS") ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function adminConfigured() {
  return parseAdminEmails().length > 0;
}

export async function requireAdmin(req: Request): Promise<AdminUser> {
  const emails = parseAdminEmails();
  if (emails.length === 0) throw new Error("Функция не настроена (ADMIN_EMAILS)");

  const header = req.headers.get("Authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) throw new Error("unauthorized");

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!url || !anon) throw new Error("Функция не настроена (SUPABASE_ANON_KEY)");

  const authClient = createClient(url, anon);
  const { data, error } = await authClient.auth.getUser(token);
  const email = data.user?.email?.trim().toLowerCase() ?? "";
  if (error || !data.user || !email || !emails.includes(email)) {
    throw new Error("unauthorized");
  }
  return { id: data.user.id, email };
}

export function adminClient(): SupabaseClient {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
}

export function adminAuthStatus(msg: string) {
  if (msg.includes("ADMIN_EMAILS") || msg.includes("SUPABASE_ANON_KEY")) return 503;
  if (msg.includes("unauthorized")) return 401;
  return 500;
}

export function adminAuthMessage(msg: string) {
  if (msg.includes("unauthorized")) return "Нет доступа к админ-панели";
  return msg;
}
