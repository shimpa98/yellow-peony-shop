import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase, supabaseAnonKey, supabaseUrl } from '../lib/supabase'
import { useTelegram } from '../hooks/useTelegram'
import { useTranslation } from '../i18n/translations'
import { getProductPrice as calcProductPrice } from '../lib/product'
import { AppContext } from './useApp'


export function AppProvider({ children }) {
  const { user: tgUser, webApp, isTelegram, colorScheme, toggleTheme } = useTelegram()
  const { t } = useTranslation()
  const [dbUser, setDbUser] = useState(null)
  const [categories, setCategories] = useState([])
  const [products, setProducts] = useState([])
  const [cart, setCart] = useState([])
  const [favorites, setFavorites] = useState([])
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState(null)
  const noticeTimer = useRef(null)

  const userId = tgUser?.id

  const showNotice = useCallback((message) => {
    setNotice(message)
    clearTimeout(noticeTimer.current)
    noticeTimer.current = setTimeout(() => setNotice(null), 2800)
  }, [])

  const syncUser = useCallback(async () => {
    if (!userId) return null

    const { data, error } = await supabase
      .from('users')
      .upsert(
        {
          telegram_id: userId,
          username: tgUser.username ?? null,
          first_name: tgUser.first_name ?? null,
          last_name: tgUser.last_name ?? null,
          photo_url: tgUser.photo_url ?? null,
        },
        { onConflict: 'telegram_id' },
      )
      .select()
      .single()

    if (error) {
      console.error('User sync error:', error)
      return null
    }

    setDbUser(data)
    return data
  }, [userId, tgUser])

  const loadCatalog = useCallback(async () => {
    const [{ data: cats }, { data: prods }] = await Promise.all([
      supabase.from('categories').select('*').order('sort_order').order('name'),
      supabase.from('products').select('*').order('name'),
    ])
    setCategories(cats ?? [])
    setProducts(prods ?? [])
  }, [])

  // Вне Telegram у покупателя нет id — корзину и избранное не запрашиваем,
  // чтобы не отправлять в bigint-колонку строку 'anonymous'
  const loadCart = useCallback(async () => {
    if (!userId) {
      setCart([])
      return
    }
    const { data } = await supabase.from('cart').select('*, products(*)').eq('user_id', userId)
    setCart(data ?? [])
  }, [userId])

  const loadFavorites = useCallback(async () => {
    if (!userId) {
      setFavorites([])
      return
    }
    const { data } = await supabase.from('favorites').select('product_id, products(*)').eq('user_id', userId)
    setFavorites((data ?? []).map((f) => f.products).filter(Boolean))
  }, [userId])

  const loadOrders = useCallback(async () => {
    if (!userId) {
      setOrders([])
      return
    }
    const { data } = await supabase
      .from('orders')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
    setOrders(data ?? [])
  }, [userId])

  useEffect(() => {
    let cancelled = false

    async function init() {
      setLoading(true)
      try {
        await loadCatalog()
      } catch (error) {
        console.error('Catalog load error:', error)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    init()

    return () => {
      cancelled = true
    }
  }, [loadCatalog])

  useEffect(() => {
    if (!userId) return

    async function syncUserData() {
      try {
        await syncUser()
        await Promise.all([loadCart(), loadFavorites(), loadOrders()])
      } catch (error) {
        console.error('User sync error:', error)
      }
    }

    syncUserData()
  }, [userId, syncUser, loadCart, loadFavorites, loadOrders])

  // Тема Telegram → атрибут data-theme на <html>; действует на всех маршрутах,
  // включая админку (она вне Layout)
  useEffect(() => {
    document.documentElement.dataset.theme = colorScheme
  }, [colorScheme])

  const requireTelegram = useCallback(() => {
    showNotice(t.needTelegram)
    return { error: t.needTelegram }
  }, [showNotice, t.needTelegram])

  const addToCart = useCallback(
    async (productId, quantity = 1, priceOption = null) => {
      if (!userId) return requireTelegram()

      const { error } = await supabase.from('cart').upsert(
        {
          user_id: userId,
          product_id: productId,
          quantity,
          price_option: priceOption,
        },
        { onConflict: 'user_id,product_id' },
      )

      if (!error) await loadCart()
      webApp?.HapticFeedback?.impactOccurred('light')
      return { error: error?.message }
    },
    [userId, loadCart, webApp, requireTelegram],
  )

  const updateCartQuantity = useCallback(
    async (productId, quantity) => {
      if (!userId) return requireTelegram()

      if (quantity <= 0) {
        await supabase.from('cart').delete().eq('user_id', userId).eq('product_id', productId)
      } else {
        await supabase.from('cart').update({ quantity }).eq('user_id', userId).eq('product_id', productId)
      }
      await loadCart()
    },
    [userId, loadCart, requireTelegram],
  )

  const removeFromCart = useCallback(
    async (productId) => {
      if (!userId) return requireTelegram()

      await supabase.from('cart').delete().eq('user_id', userId).eq('product_id', productId)
      await loadCart()
      webApp?.HapticFeedback?.impactOccurred('light')
    },
    [userId, loadCart, webApp, requireTelegram],
  )

  const toggleFavorite = useCallback(
    async (productId) => {
      if (!userId) return requireTelegram()

      const isFav = favorites.some((p) => p.id === productId)

      if (isFav) {
        await supabase.from('favorites').delete().eq('user_id', userId).eq('product_id', productId)
      } else {
        await supabase.from('favorites').insert({ user_id: userId, product_id: productId })
      }

      await loadFavorites()
      webApp?.HapticFeedback?.impactOccurred('medium')
      return { isFav: !isFav }
    },
    [userId, favorites, loadFavorites, webApp, requireTelegram],
  )

  const isFavorite = useCallback((productId) => favorites.some((p) => p.id === productId), [favorites])

  const getProductPrice = useCallback(
    (product, priceOption) => calcProductPrice(product, priceOption),
    [],
  )

  const cartTotal = useMemo(() => {
    return cart.reduce((sum, item) => {
      const price = calcProductPrice(item.products, item.price_option) ?? 0
      return sum + price * item.quantity
    }, 0)
  }, [cart])

  const cartCount = useMemo(() => cart.reduce((sum, item) => sum + item.quantity, 0), [cart])

  // Позиции «Цена по запросу»: в итог не входят, но заказ не блокируют
  const cartUnpricedCount = useMemo(
    () => cart.filter((it) => calcProductPrice(it.products, it.price_option) == null).length,
    [cart],
  )

  const placeOrder = useCallback(
    async ({ deliveryAddress, phone, comment, requestId }) => {
      if (!userId) return requireTelegram()
      if (cart.length === 0) return { error: 'Корзина пуста' }

      const blocked = cart.find(
        (it) => it.products && (it.products.is_available_for_order === false || !it.products.in_stock),
      )
      if (blocked) return { error: t.unavailableInCart }
      if (!requestId) return { error: t.orderFailed }

      const afterOrder = async () => {
        if (phone && phone !== dbUser?.phone) {
          await supabase.from('users').update({ phone }).eq('telegram_id', userId)
          setDbUser((u) => (u ? { ...u, phone } : u))
        }
        await Promise.all([loadCart(), loadOrders()])
        webApp?.HapticFeedback?.notificationOccurred('success')
      }

      const payload = {
        init_data: webApp?.initData || null,
        request_id: requestId,
        items: cart.map((it) => ({
          product_id: it.product_id,
          quantity: it.quantity,
          price_option: it.price_option || null,
        })),
        delivery_address: deliveryAddress,
        phone,
        comment,
      }

      // Оформление ТОЛЬКО на сервере: подпись initData проверяется функцией,
      // цены/итог/очистка корзины — одной транзакцией create_order() в БД.
      // Клиентского fallback в проде нет: при сбое корзина сохраняется.
      // Для локальной разработки без функции: VITE_ALLOW_CLIENT_ORDERS=true
      // (или режим npm run dev).
      try {
        const res = await fetch(`${supabaseUrl}/functions/v1/place-order`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: supabaseAnonKey,
            Authorization: `Bearer ${supabaseAnonKey}`,
          },
          body: JSON.stringify(payload),
        })
        const data = await res.json().catch(() => ({}))
        if (res.ok && data.ok) {
          await afterOrder()
          return { error: null }
        }
        if (res.status !== 404) return { error: data.error || t.orderFailed }
        // 404 — функция не задеплоена: прод не идёт на клиент (см. ниже)
      } catch {
        // сеть/функция недоступны
      }

      const allowClientOrders =
        import.meta.env.DEV || import.meta.env.VITE_ALLOW_CLIENT_ORDERS === 'true'
      if (!allowClientOrders) return { error: t.orderUnavailable }

      // --- локальная разработка: прямая вставка (fallback) ---
      const items = cart.map((item) => ({
        product_id: item.product_id,
        name: item.products?.name,
        quantity: item.quantity,
        price: calcProductPrice(item.products, item.price_option) ?? null,
        price_option: item.price_option || null,
      }))

      const total = items.reduce((sum, i) => sum + (i.price ?? 0) * i.quantity, 0)

      const { error } = await supabase.from('orders').insert({
        user_id: userId,
        request_id: requestId,
        items,
        total,
        delivery_address: deliveryAddress,
        phone,
        comment,
        status: 'new',
      })

      if (error) {
        // идемпотентность: повтор с тем же requestId возвращает существующий заказ
        if (error.code === '23505') {
          const { data: existing } = await supabase
            .from('orders')
            .select('id')
            .eq('user_id', userId)
            .eq('request_id', requestId)
            .maybeSingle()
          if (existing) {
            await afterOrder()
            return { error: null }
          }
        }
        return { error: error.message }
      }

      await afterOrder()
      return { error: null }
    },
    [userId, cart, dbUser, loadCart, loadOrders, webApp, requireTelegram, t.unavailableInCart, t.orderFailed, t.orderUnavailable],
  )

  const updatePhone = useCallback(
    async (phone) => {
      if (!userId) return requireTelegram()
      const { error } = await supabase.from('users').update({ phone }).eq('telegram_id', userId)
      if (!error) setDbUser((u) => (u ? { ...u, phone } : u))
      return { error: error?.message }
    },
    [userId, requireTelegram],
  )

  const value = {
    tgUser,
    dbUser,
    webApp,
    isTelegram,
    loading,
    categories,
    products,
    cart,
    favorites,
    orders,
    cartTotal,
    cartCount,
    cartUnpricedCount,
    addToCart,
    updateCartQuantity,
    removeFromCart,
    toggleFavorite,
    isFavorite,
    getProductPrice,
    placeOrder,
    updatePhone,
    refreshOrders: loadOrders,
    notice,
    showNotice,
    colorScheme,
    toggleTheme,
    t,
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

