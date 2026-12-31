import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useApp } from '../context/useApp'
import FlyToCart from './FlyToCart'
import { LAND_EVENT } from '../lib/motion'
import './Layout.css'

function IconCatalog() {
  return (
    <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="2" />
    </svg>
  )
}

function IconHeart({ filled }) {
  return (
    <svg viewBox="0 0 24 24" width="23" height="23" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 20.3 4.9 13a4.6 4.6 0 0 1 0-6.5 4.5 4.5 0 0 1 6.4 0l.7.7.7-.7a4.5 4.5 0 0 1 6.4 0 4.6 4.6 0 0 1 0 6.5Z" />
    </svg>
  )
}

function IconCart() {
  return (
    <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 8h14l-1.2 11a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8Z" />
      <path d="M9 10V6.5a3 3 0 0 1 6 0V10" />
    </svg>
  )
}

function IconProfile() {
  return (
    <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8.2" r="3.7" />
      <path d="M4.8 20a7.2 7.2 0 0 1 14.4 0" />
    </svg>
  )
}

const navItems = [
  { to: '/', label: 'Каталог', icon: IconCatalog },
  { to: '/favorites', label: 'Избранное', icon: IconHeart },
  { to: '/cart', label: 'Корзина', icon: IconCart, badge: 'cart' },
  { to: '/profile', label: 'Профиль', icon: IconProfile },
]

export default function Layout() {
  const { cartCount, loading, webApp, colorScheme, notice } = useApp()
  const location = useLocation()
  const navigate = useNavigate()
  const [cartLanded, setCartLanded] = useState(false)
  const prevCount = useRef(cartCount)

  // Цвет шапки/фона окна Telegram под тему (сам атрибут темы ставит AppProvider)
  useEffect(() => {
    try {
      webApp?.setHeaderColor?.('bg_color')
      webApp?.setBackgroundColor?.('bg_color')
    } catch {
      // вне Telegram методы WebApp недоступны
    }
  }, [colorScheme, webApp])

  // Кнопка «Назад» в шапке Telegram на всех страницах, кроме каталога
  useEffect(() => {
    const backButton = webApp?.BackButton
    if (!backButton) return undefined

    if (location.pathname === '/') {
      backButton.hide()
      return undefined
    }

    const onBack = () => (window.history.length > 1 ? navigate(-1) : navigate('/'))
    try {
      backButton.onClick(onBack)
      backButton.show()
    } catch {
      // вне Telegram кнопки нет
    }
    return () => {
      try {
        backButton.offClick(onBack)
        backButton.hide()
      } catch {
        // см. выше
      }
    }
  }, [location.pathname, webApp, navigate])

  useEffect(() => {
    let timer
    function onLand() {
      setCartLanded(true)
      clearTimeout(timer)
      timer = setTimeout(() => setCartLanded(false), 420)
    }
    window.addEventListener(LAND_EVENT, onLand)
    return () => {
      window.removeEventListener(LAND_EVENT, onLand)
      clearTimeout(timer)
    }
  }, [])

  useEffect(() => {
    prevCount.current = cartCount
  }, [cartCount])

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="loading-flower">🌷</div>
        <p>Загрузка...</p>
      </div>
    )
  }

  return (
    <div className="app-layout">
      <main className="app-main">
        <div key={location.pathname} className="page-enter">
          <Outlet />
        </div>
      </main>

      {notice && (
        <div className="app-toast" role="status">
          {notice}
        </div>
      )}

      <FlyToCart />

      <nav className="bottom-nav">
        {navItems.map(({ to, label, icon: Icon, badge }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
          >
            {({ isActive }) => (
              <>
                <span
                  className={`nav-icon${badge === 'cart' && cartLanded ? ' is-landing' : ''}`}
                  {...(badge === 'cart' ? { 'data-cart-target': '' } : {})}
                >
                  <Icon filled={isActive} />
                  {badge === 'cart' && cartCount > 0 && (
                    <span
                      key={cartCount}
                      className={`nav-badge${cartCount !== prevCount.current ? ' is-popping' : ''}`}
                    >
                      {cartCount > 99 ? '99+' : cartCount}
                    </span>
                  )}
                </span>
                <span className="nav-label">{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
