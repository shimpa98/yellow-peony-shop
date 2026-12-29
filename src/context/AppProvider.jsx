import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { callPlaceOrder, callShop } from '../lib/api'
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
  const shopAuth = useMemo(
    () => ({ initData: webApp?.initData || null, user: tgUser }),
    [webApp, tgUser],
  )

  const showNotice = useCallback((message) => {
    setNotice(message)
    clearTimeout(noticeTimer.current)
    noticeTimer.current = setTimeout(() => setNotice(null), 2800)
  }, [])

  const applyShopState = useCallback((data) => {
    if (data.user) setDbUser(data.user)
    if (Array.isArray(data.cart)) setCart(data.cart)
    if (Array.isArray(data.favorites)) setFavorites(data.favorites)
    if (Array.isArray(data.orders)) setOrders(data.orders)
  }, [])

  const loadCatalog = useCallback(async () => {
    const [{ data: cats }, { data: prods }] = await Promise.all([
      supabase.from('categories').select('*').order('sort_order').order('name'),
      supabase.from('products').select('*').order('name'),
    ])
    setCategories(cats ?? [])
    setProducts(prods ?? [])
  }, [])

  const loadShopState = useCallback(async () => {
    if (!userId) {
      setDbUser(null)
      setCart([])
      setFavorites([])
      setOrders([])
      return
    }
    const data = await callShop('get_state', {}, shopAuth)
    applyShopState(data)
  }, [userId, shopAuth, applyShopState])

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
        await callShop('sync_user', {}, shopAuth)
        await loadShopState()
      } catch (error) {
        console.error('User sync error:', error)
      }
    }

    syncUserData()
  }, [userId, shopAuth, loadShopState])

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

      try {
        const data = await callShop(
          'cart_upsert',
          { product_id: productId, quantity, price_option: priceOption },
          shopAuth,
        )
        applyShopState(data)
        webApp?.HapticFeedback?.impactOccurred('light')
        return { error: null }
      } catch (error) {
        return { error: error.message }
      }
    },
    [userId, shopAuth, applyShopState, webApp, requireTelegram],
  )

  const updateCartQuantity = useCallback(
    async (productId, quantity) => {
      if (!userId) return requireTelegram()

      try {
        const data = await callShop('cart_update', { product_id: productId, quantity }, shopAuth)
        applyShopState(data)
      } catch (error) {
        console.error('Cart update error:', error)
      }
    },
    [userId, shopAuth, applyShopState, requireTelegram],
  )

  const removeFromCart = useCallback(
    async (productId) => {
      if (!userId) return requireTelegram()

      try {
        const data = await callShop('cart_remove', { product_id: productId }, shopAuth)
        applyShopState(data)
        webApp?.HapticFeedback?.impactOccurred('light')
      } catch (error) {
        console.error('Cart remove error:', error)
      }
    },
    [userId, shopAuth, applyShopState, webApp, requireTelegram],
  )

  const toggleFavorite = useCallback(
    async (productId) => {
      if (!userId) return requireTelegram()

      try {
        const data = await callShop('favorite_toggle', { product_id: productId }, shopAuth)
        applyShopState(data)
        webApp?.HapticFeedback?.impactOccurred('medium')
        return { isFav: Boolean(data.is_favorite) }
      } catch (error) {
        return { error: error.message }
      }
    },
    [userId, shopAuth, applyShopState, webApp, requireTelegram],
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

      try {
        await callPlaceOrder(
          {
            request_id: requestId,
            items: cart.map((it) => ({
              product_id: it.product_id,
              quantity: it.quantity,
              price_option: it.price_option || null,
            })),
            delivery_address: deliveryAddress,
            phone,
            comment,
          },
          shopAuth,
        )
        if (phone && phone !== dbUser?.phone) {
          const data = await callShop('update_phone', { phone }, shopAuth)
          if (data.user) setDbUser(data.user)
        }
        await loadShopState()
        webApp?.HapticFeedback?.notificationOccurred('success')
        return { error: null }
      } catch (error) {
        if (error.status === 404) return { error: t.orderUnavailable }
        return { error: error.message || t.orderFailed }
      }
    },
    [userId, cart, dbUser, shopAuth, loadShopState, webApp, requireTelegram, t.unavailableInCart, t.orderFailed, t.orderUnavailable],
  )

  const updatePhone = useCallback(
    async (phone) => {
      if (!userId) return requireTelegram()
      try {
        const data = await callShop('update_phone', { phone }, shopAuth)
        if (data.user) setDbUser(data.user)
        return { error: null }
      } catch (error) {
        return { error: error.message }
      }
    },
    [userId, shopAuth, requireTelegram],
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
    refreshOrders: loadShopState,
    notice,
    showNotice,
    colorScheme,
    toggleTheme,
    t,
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}
