import { useCallback, useEffect, useMemo, useState } from 'react'

const DEV_USER = {
  id: 123456789,
  first_name: 'Тест',
  last_name: 'Пользователь',
  username: 'test_user',
}

const OVERRIDE_KEY = 'yp-theme'

function getWebApp() {
  if (typeof window === 'undefined') return null
  return window.Telegram?.WebApp ?? null
}

function readUser(webApp) {
  return webApp?.initDataUnsafe?.user ?? null
}

function initWebApp(tg) {
  try {
    tg.ready?.()
    tg.expand?.()
  } catch (error) {
    console.warn('Telegram WebApp init:', error)
  }
}

// Яркость фона из "#rrggbb" (0..1); null — не удалось распознать
function bgLuminance(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '')
  if (!m) return null
  const n = parseInt(m[1], 16)
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255
}

// Автотема: colorScheme Telegram; если клиент врёт (десктоп шлёт 'light'
// при тёмной теме) — смотрим на реальный цвет фона themeParams;
// вне Telegram — системная prefers-color-scheme.
export function detectTheme(tg) {
  if (tg?.colorScheme === 'dark') return 'dark'
  const lum = bgLuminance(tg?.themeParams?.bg_color)
  if (lum != null) return lum < 0.45 ? 'dark' : 'light'
  return window.matchMedia?.('(prefers-color-scheme: dark)')?.matches ? 'dark' : 'light'
}

export function readOverride() {
  try {
    const v = window.localStorage?.getItem(OVERRIDE_KEY)
    return v === 'dark' || v === 'light' ? v : null
  } catch {
    return null
  }
}

export function useTelegram() {
  const [webApp, setWebApp] = useState(null)
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(false)
  const [auto, setAuto] = useState(() => detectTheme(getWebApp()))
  const [override, setOverride] = useState(readOverride)

  // Ручной выбор важнее автодетекта и живёт в localStorage
  const colorScheme = useMemo(() => override ?? auto, [override, auto])

  const toggleTheme = useCallback(() => {
    setOverride((prev) => {
      const next = (prev ?? (detectTheme(getWebApp()) || 'light')) === 'dark' ? 'light' : 'dark'
      try {
        window.localStorage?.setItem(OVERRIDE_KEY, next)
      } catch {
        // localStorage может быть недоступен — тема применится до перезагрузки
      }
      return next
    })
  }, [])

  useEffect(() => {
    let cancelled = false

    function finish(tg, tgUser) {
      if (cancelled) return
      console.log('Telegram WebApp ready:', { hasWebApp: !!tg, hasUser: !!tgUser })
      setWebApp(tg)
      setUser(tgUser)
      setAuto(detectTheme(tg))
      setReady(true)
    }

    // Системная тема (встроенный браузер Telegram её отдаёт)
    const media = window.matchMedia?.('(prefers-color-scheme: dark)')
    const onMedia = () => {
      if (!cancelled) setAuto(detectTheme(getWebApp()))
    }
    try {
      media?.addEventListener?.('change', onMedia)
    } catch {
      // старые WebView без addEventListener у matchMedia
    }

    const onThemeChange = () => {
      if (!cancelled) setAuto(detectTheme(getWebApp()))
    }

    const tg = getWebApp()
    if (tg) {
      initWebApp(tg)
      try {
        tg.onEvent('themeChanged', onThemeChange)
      } catch {
        // старая версия клиента без событий
      }
      finish(tg, readUser(tg))
      return () => {
        cancelled = true
        try {
          tg.offEvent('themeChanged', onThemeChange)
        } catch {
          // см. выше
        }
        media?.removeEventListener?.('change', onMedia)
      }
    }

    if (import.meta.env.DEV) {
      console.log('Using DEV_USER for development')
      finish(null, DEV_USER)
      return () => {
        cancelled = true
        media?.removeEventListener?.('change', onMedia)
      }
    }

    console.log('Telegram WebApp not found, waiting...')
    let attempts = 0
    const timer = window.setInterval(() => {
      attempts += 1
      const lateTg = getWebApp()
      if (lateTg) {
        window.clearInterval(timer)
        initWebApp(lateTg)
        try {
          lateTg.onEvent('themeChanged', onThemeChange)
        } catch {
          // старая версия клиента без событий
        }
        finish(lateTg, readUser(lateTg))
      } else if (attempts >= 20) {
        window.clearInterval(timer)
        console.warn('Telegram WebApp not found after 20 attempts, running without Telegram')
        finish(null, null)
      }
    }, 100)

    return () => {
      cancelled = true
      window.clearInterval(timer)
      media?.removeEventListener?.('change', onMedia)
    }
  }, [])

  return {
    webApp,
    user,
    ready,
    colorScheme,
    toggleTheme,
    isTelegram: Boolean(user),
  }
}
