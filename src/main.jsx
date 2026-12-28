import { Component } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Clean Telegram query parameters from URL hash immediately
if (window.location.hash) {
  const hash = window.location.hash
  if (hash.includes('tgWebAppData') || hash.includes('tgWebAppVersion')) {
    // Force redirect to root
    window.history.replaceState(null, '', '#/')
    console.log('Cleaned Telegram parameters from hash:', hash, '->', '#/')
  }
}

// Тема — как можно раньше, до первого рендера: в тёмном Telegram не мигнёт светлым.
// Вне Telegram (браузер, встроенное окно) ориентируемся на системную тему.
try {
  const tg = window.Telegram?.WebApp
  const dark = tg?.colorScheme ? tg.colorScheme === 'dark' : !!window.matchMedia?.('(prefers-color-scheme: dark)')?.matches
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
} catch {
  // остаётся светлая тема по умолчанию
}

class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 24, fontFamily: 'sans-serif' }}>
          <h1>Ошибка загрузки</h1>
          <p>{this.state.error.message}</p>
        </div>
      )
    }

    return this.props.children
  }
}

createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
)
