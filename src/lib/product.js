// Общие утилиты товара: варианты цены, «от …», бронь, форматирование.
// Используется карточкой, страницей товара, корзиной и контекстом —
// метки вариантов вычисляются одинаково во всех местах.

export function getPriceOptions(product) {
  if (!product?.price_options) return []
  const arr = Array.isArray(product.price_options) ? product.price_options : []
  return arr.filter(Boolean)
}

// Размеры горшков из названия: «… р9, С2, с3» → ['р9', 'С2', 'с3']
const POT_RE = /(?:^|[\s,(])((?:[cс]\d+|р9|окс))(?=$|[\s,),])/gi

function potTokens(name) {
  const out = []
  for (const m of String(name || '').matchAll(POT_RE)) out.push(m[1])
  return out
}

// Нормализованные варианты: { label, price, description, reserved }
// Если в названии столько же размеров горшков, сколько цен без подписей —
// подписи берём из названия (р9 → 5 BYN, с2 → 8 BYN и т.д.).
export function getOptions(product) {
  const raw = getPriceOptions(product)
  if (raw.length === 0) return []
  const tokens = potTokens(product.name)
  const allUnlabeled = raw.every((o) => !String(o.label || o.name || '').trim() && (!o.option || o.option === 'default'))
  const useTokens = allUnlabeled && tokens.length === raw.length
  return raw.map((o, i) => ({
    label: useTokens ? tokens[i] : String(o.label || o.name || o.option || '').trim(),
    price: o.price == null ? null : Number(o.price),
    description: o.description || '',
    reserved: String(o.option || o.label || '').toLowerCase() === 'бронь',
  }))
}

export function isReserved(product) {
  return getOptions(product).some((o) => o.reserved)
}

export function hasPrice(product) {
  return product?.price != null || getOptions(product).some((o) => o.price != null)
}

// Выбор варианта нужен, когда цен несколько — иначе одну цену не из чего выбирать.
export function needsOptionChoice(product) {
  return getOptions(product).length > 1
}

// Цена по выбранному варианту; без выбора — минимальная (для «от …»).
export function getProductPrice(product, optionLabel = null) {
  const options = getOptions(product).filter((o) => o.price != null)
  if (optionLabel) {
    const opt = options.find((o) => o.label === optionLabel)
    if (opt) return opt.price
  }
  if (product?.price != null) return Number(product.price)
  if (options.length > 0) return Math.min(...options.map((o) => o.price))
  return null
}

export function formatPrice(price, currency = 'BYN') {
  if (price == null) return null
  return new Intl.NumberFormat('ru-RU', { style: 'currency', currency, maximumFractionDigits: 0 }).format(price)
}

// Стабильная «иконка-заглушка» по названию товара
const PLACEHOLDERS = ['🌸', '🌷', '🌼', '🌻', '🌿', '🪻']

export function placeholderEmoji(name) {
  let h = 0
  for (const ch of String(name || '')) h = (h * 31 + ch.codePointAt(0)) >>> 0
  return PLACEHOLDERS[h % PLACEHOLDERS.length]
}
