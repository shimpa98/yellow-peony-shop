import { useEffect, useState } from 'react'

const DEV_USER = {
  id: 123456789,
  first_name: 'Тест',
  last_name: 'Пользователь',
  username: 'test_user',
}

function getWebApp() {
  if (typeof window === 'undefined') return null
  return window.Telegram?.WebApp ?? null
}

// Тема: сначала Telegram, вне его — системная
function theme(tg) {
  if (tg?.colorScheme) return tg.colorScheme === 'dark' ? 'dark' : 'light'
  return window.matchMedia?.('(prefers-color-scheme: dark)')?.matches ? 'dark' : 'light'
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

export function useTelegram() {
  const [webApp, setWebApp] = useState(null)
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(false)
  const [colorScheme, setColorScheme] = useState(() => theme(getWebApp()))

  useEffect(() => {
    let cancelled = false

    function finish(tg, tgUser) {
      if (cancelled) return
      console.log('Telegram WebApp ready:', { hasWebApp: !!tg, hasUser: !!tgUser })
      setWebApp(tg)
      setUser(tgUser)
      setColorScheme(theme(tg))
      setReady(true)
    }

    // Вне Telegram следим за системной темой (встроенный браузер Telegram её отдаёт)
    const media = window.matchMedia?.('(prefers-color-scheme: dark)')
    const onMedia = (e) => {
      if (!cancelled && !getWebApp()) setColorScheme(e.matches ? 'dark' : 'light')
    }
    try {
      media?.addEventListener?.('change', onMedia)
    } catch {
      // старые WebView без addEventListener у matchMedia
    }

    const onThemeChange = () => {
      if (!cancelled) setColorScheme(theme(getWebApp()))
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
    isTelegram: Boolean(user),
  }
}
