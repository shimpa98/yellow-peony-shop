import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { FLY_EVENT, notifyCartLanded, prefersReducedMotion } from '../lib/motion'
import './FlyToCart.css'

function rectCenter(rect) {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
}

function flyAlongArc(node, from, to, size) {
  const duration = 680
  const start = performance.now()
  const mid = {
    x: (from.x + to.x) / 2 + (to.x >= from.x ? -28 : 28),
    y: Math.min(from.y, to.y) - 110,
  }

  return new Promise((resolve) => {
    function frame(now) {
      const t = Math.min(1, (now - start) / duration)
      const e = 1 - (1 - t) ** 3
      const x = (1 - e) ** 2 * from.x + 2 * (1 - e) * e * mid.x + e ** 2 * to.x
      const y = (1 - e) ** 2 * from.y + 2 * (1 - e) * e * mid.y + e ** 2 * to.y
      const scale = 1 - e * 0.72
      const fade = t < 0.82 ? 1 : Math.max(0, 1 - (t - 0.82) / 0.18)
      node.style.transform = `translate(${x - size / 2}px, ${y - size / 2}px) scale(${scale})`
      node.style.opacity = String(fade)
      if (t < 1) {
        requestAnimationFrame(frame)
      } else {
        resolve()
      }
    }
    requestAnimationFrame(frame)
  })
}

export default function FlyToCart() {
  const layerRef = useRef(null)

  useEffect(() => {
    async function onFly(event) {
      const target = document.querySelector('[data-cart-target]')
      if (!target) {
        notifyCartLanded()
        return
      }

      if (prefersReducedMotion()) {
        notifyCartLanded()
        return
      }

      const source = event.detail?.source
      const sourceRect = source?.getBoundingClientRect?.()
      const targetRect = target.getBoundingClientRect()
      if (!sourceRect || sourceRect.width < 8 || targetRect.width < 4) {
        notifyCartLanded()
        return
      }

      const layer = layerRef.current
      if (!layer) {
        notifyCartLanded()
        return
      }

      const size = Math.max(56, Math.min(sourceRect.width, sourceRect.height, 120))
      const node = document.createElement('div')
      node.className = 'fly-to-cart'
      node.style.width = `${size}px`
      node.style.height = `${size}px`

      const imageUrl = event.detail?.imageUrl
      if (imageUrl) {
        const img = document.createElement('img')
        img.src = imageUrl
        img.alt = ''
        node.appendChild(img)
      } else {
        node.classList.add('is-emoji')
        node.textContent = event.detail?.emoji || '🌷'
      }

      layer.appendChild(node)
      await flyAlongArc(node, rectCenter(sourceRect), rectCenter(targetRect), size)
      node.remove()
      notifyCartLanded()
    }

    window.addEventListener(FLY_EVENT, onFly)
    return () => window.removeEventListener(FLY_EVENT, onFly)
  }, [])

  return createPortal(<div ref={layerRef} className="fly-to-cart-layer" aria-hidden="true" />, document.body)
}
