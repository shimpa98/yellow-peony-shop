// Edge Function: admin
// Операции админки: статистика, товары, заказы, фото.
// Доступ только у пользователей Auth, чей email есть в ADMIN_EMAILS.

import { json, optionsResponse, readJson } from "../_shared/http.ts";
import {
  adminAuthMessage,
  adminAuthStatus,
  adminClient,
  requireAdmin,
} from "../_shared/admin.ts";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ORDER_STATUSES = new Set(["new", "processing", "delivering", "completed", "cancelled"]);
const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
};
const BUCKET = "product-images";
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function asUuid(value: unknown) {
  return typeof value === "string" && UUID_RE.test(value) ? value : null;
}

function asText(value: unknown, max = 4000) {
  if (value == null) return null;
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text) return null;
  return text.slice(0, max);
}

function asPrice(value: unknown) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100) / 100;
}

function asBool(value: unknown, fallback: boolean) {
  return typeof value === "boolean" ? value : fallback;
}

function sanitizePriceOptions(value: unknown) {
  if (value == null) return null;
  if (!Array.isArray(value)) return null;
  return value.slice(0, 20).map((item) => {
    const row = item && typeof item === "object" ? item as Record<string, unknown> : {};
    return {
      label: asText(row.label ?? row.name, 80),
      price: asPrice(row.price),
      description: asText(row.description, 200),
      option: asText(row.option, 40),
    };
  });
}

function productPayload(body: Record<string, unknown>) {
  const name = asText(body.name, 300);
  if (!name) return null;
  const categoryId = body.category_id == null || body.category_id === ""
    ? null
    : asUuid(body.category_id);
  if (body.category_id && !categoryId) return null;
  return {
    name,
    description: asText(body.description, 4000),
    category_id: categoryId,
    price: asPrice(body.price),
    price_options: sanitizePriceOptions(body.price_options),
    image_url: asText(body.image_url, 1000),
    in_stock: asBool(body.in_stock, true),
    is_available_for_order: asBool(body.is_available_for_order, true),
  };
}

async function listImages(
  supabase: ReturnType<typeof adminClient>,
  prefix = "",
  depth = 0,
): Promise<Array<{ name: string; url: string }>> {
  if (depth > 5) return [];
  const { data, error } = await supabase.storage.from(BUCKET).list(prefix, {
    limit: 100,
    offset: 0,
    sortBy: { column: "created_at", order: "desc" },
  });
  if (error) throw new Error(error.message);
  const out: Array<{ name: string; url: string }> = [];
  for (const item of data ?? []) {
    const path = prefix ? `${prefix}/${item.name}` : item.name;
    const isFile = Boolean(item.id) || /\.[a-z0-9]+$/i.test(item.name);
    if (!isFile) {
      out.push(...await listImages(supabase, path, depth + 1));
      continue;
    }
    if (!/\.(jpg|jpeg|png|gif|webp)$/i.test(item.name)) continue;
    const { data: urlData } = supabase.storage.from(BUCKET).getPublicUrl(path);
    out.push({ name: path, url: urlData.publicUrl });
  }
  return out;
}

function decodeBase64(value: string) {
  const clean = value.includes(",") ? value.slice(value.indexOf(",") + 1) : value;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return optionsResponse();
  if (req.method !== "POST") return json({ error: "POST only", code: "validation" }, 405);

  try {
    try {
      await requireAdmin(req);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const status = adminAuthStatus(msg);
      return json({
        error: adminAuthMessage(msg),
        code: status === 503 ? "server" : "unauthorized",
      }, status);
    }

    const body = await readJson(req);
    if (!body) return json({ error: "Некорректный запрос", code: "validation" }, 400);
    const action = typeof body.action === "string" ? body.action : "";
    const supabase = adminClient();

    if (action === "me") {
      return json({ ok: true });
    }

    if (action === "stats") {
      const [products, orders, pendingOrders, unpricedOrders] = await Promise.all([
        supabase.from("products").select("id", { count: "exact", head: true }),
        supabase.from("orders").select("id", { count: "exact", head: true }),
        supabase.from("orders").select("id", { count: "exact", head: true }).eq("status", "new"),
        supabase.from("orders").select("id", { count: "exact", head: true }).eq(
          "pricing_status",
          "pending_confirmation",
        ),
      ]);
      for (const part of [products, orders, pendingOrders, unpricedOrders]) {
        if (part.error) throw new Error(part.error.message);
      }
      return json({
        ok: true,
        stats: {
          products: products.count ?? 0,
          orders: orders.count ?? 0,
          pendingOrders: pendingOrders.count ?? 0,
          unpricedOrders: unpricedOrders.count ?? 0,
        },
      });
    }

    if (action === "products_list") {
      const [{ data: products, error: productsError }, { data: categories, error: catsError }] =
        await Promise.all([
          supabase.from("products").select("*").order("name"),
          supabase.from("categories").select("*").order("name"),
        ]);
      if (productsError) throw new Error(productsError.message);
      if (catsError) throw new Error(catsError.message);
      return json({ ok: true, products: products ?? [], categories: categories ?? [] });
    }

    if (action === "product_save") {
      const payload = productPayload(body);
      if (!payload) return json({ error: "Некорректные данные товара", code: "validation" }, 400);
      const id = asUuid(body.id);
      if (body.id && !id) return json({ error: "Некорректный товар", code: "validation" }, 400);
      const query = id
        ? supabase.from("products").update(payload).eq("id", id).select().single()
        : supabase.from("products").insert(payload).select().single();
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return json({ ok: true, product: data });
    }

    if (action === "product_delete") {
      const id = asUuid(body.id);
      if (!id) return json({ error: "Некорректный товар", code: "validation" }, 400);
      const { error } = await supabase.from("products").delete().eq("id", id);
      if (error) throw new Error(error.message);
      return json({ ok: true });
    }

    if (action === "orders_list") {
      const [ordersRes, usersRes] = await Promise.all([
        supabase.from("orders").select("*").order("created_at", { ascending: false }),
        supabase.from("users").select(
          "telegram_id, username, first_name, last_name, phone, photo_url",
        ),
      ]);
      if (ordersRes.error) throw new Error(ordersRes.error.message);
      if (usersRes.error) throw new Error(usersRes.error.message);
      return json({
        ok: true,
        orders: ordersRes.data ?? [],
        clients: Object.fromEntries(
          (usersRes.data ?? []).map((client) => [String(client.telegram_id), client]),
        ),
      });
    }

    if (action === "order_update") {
      const id = asUuid(body.id);
      const status = typeof body.status === "string" ? body.status : "";
      if (!id || !ORDER_STATUSES.has(status)) {
        return json({ error: "Некорректный заказ", code: "validation" }, 400);
      }
      const adminComment = body.admin_comment == null
        ? null
        : asText(body.admin_comment, 2000);
      const { data, error } = await supabase
        .from("orders")
        .update({ status, admin_comment: adminComment })
        .eq("id", id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return json({ ok: true, order: data });
    }

    if (action === "storage_list") {
      const images = await listImages(supabase);
      return json({ ok: true, images });
    }

    if (action === "storage_upload") {
      const contentType = typeof body.content_type === "string" ? body.content_type : "";
      const ext = IMAGE_TYPES[contentType];
      const raw = typeof body.content_base64 === "string" ? body.content_base64 : "";
      if (!ext || !raw) return json({ error: "Нужен файл изображения", code: "validation" }, 400);
      let bytes: Uint8Array;
      try {
        bytes = decodeBase64(raw);
      } catch {
        return json({ error: "Некорректный файл", code: "validation" }, 400);
      }
      if (bytes.byteLength === 0 || bytes.byteLength > MAX_UPLOAD_BYTES) {
        return json({ error: "Файл слишком большой", code: "validation" }, 400);
      }
      const path = `admin/${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from(BUCKET).upload(path, bytes, {
        upsert: true,
        contentType,
      });
      if (error) throw new Error(error.message);
      const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
      return json({ ok: true, path, url: data.publicUrl });
    }

    return json({ error: "Неизвестное действие", code: "validation" }, 400);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return json({ error: msg, code: "server" }, 500);
  }
});
