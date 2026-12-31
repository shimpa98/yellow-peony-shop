// Общие события анимаций витрины: полёт товара в корзину и посадка.

export const FLY_EVENT = 'yp:fly-to-cart'
export const LAND_EVENT = 'yp:cart-landed'

export function prefersReducedMotion() {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
}

export function requestFlyToCart({ source, imageUrl, emoji }) {
  window.dispatchEvent(
    new CustomEvent(FLY_EVENT, {
      detail: { source, imageUrl: imageUrl || null, emoji: emoji || '🌷' },
    }),
  )
}

export function notifyCartLanded() {
  window.dispatchEvent(new Event(LAND_EVENT))
}
