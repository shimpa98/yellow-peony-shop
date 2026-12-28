import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../context/useApp'
import { formatPrice } from '../lib/product'
import './Checkout.css'

export default function CheckoutPage() {
  const navigate = useNavigate()
  const { cart, cartTotal, cartUnpricedCount, dbUser, placeOrder, getProductPrice, t } = useApp()
  const [address, setAddress] = useState('')
  const [phone, setPhone] = useState('')
  const [syncedPhone, setSyncedPhone] = useState(null)
  const [comment, setComment] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const currency = t.currency || 'RUB'

  // request_id — идемпотентность оформления: один заказ на попытку,
  // повтор после сетевой ошибки вернёт тот же заказ, дублей не будет
  const [requestId] = useState(() =>
    crypto.randomUUID
      ? crypto.randomUUID()
      : 'xxxx-xxxx-xxxx-xxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16)),
  )

  // подставляем сохранённый телефон один раз, когда он пришёл из профиля
  if (dbUser?.phone && syncedPhone !== dbUser.phone) {
    setSyncedPhone(dbUser.phone)
    setPhone((prev) => prev || dbUser.phone)
  }

  useEffect(() => {
    if (cart.length === 0) navigate('/cart', { replace: true })
  }, [cart.length, navigate])

  if (cart.length === 0) return null

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')

    if (!address.trim()) {
      setError(t.addressRequired)
      return
    }
    if (!phone.trim()) {
      setError(t.phoneRequired)
      return
    }

    setSubmitting(true)
    const result = await placeOrder({
      deliveryAddress: address.trim(),
      phone: phone.trim(),
      comment: comment.trim() || null,
      requestId,
    })
    setSubmitting(false)

    if (result.error) {
      setError(result.error)
    } else {
      navigate('/profile', { replace: true, state: { orderSuccess: true } })
    }
  }

  return (
    <div className="page checkout-page">
      <header className="page-header">
        <h1>{t.checkoutTitle}</h1>
      </header>

      <div className="checkout-summary">
        <h2>{t.yourOrder}</h2>
        {cart.map((item) => {
          const product = item.products
          if (!product) return null
          const price = getProductPrice(product, item.price_option)
          const option = item.price_option && item.price_option !== 'default' ? ` · ${item.price_option}` : ''
          return (
            <div key={item.product_id} className="checkout-item">
              <span className="checkout-item-name">{product.name}{option} × {item.quantity}</span>
              <span className="checkout-item-price">{price != null ? formatPrice(price * item.quantity, currency) : t.requested}</span>
            </div>
          )
        })}
        <div className="checkout-total">
          <span>{t.total}</span>
          <span>
            {cartUnpricedCount > 0 && cartTotal === 0
              ? t.byRequest
              : (
                <>
                  {cartUnpricedCount > 0 && <span className="price-from">{t.from} </span>}
                  {formatPrice(cartTotal, currency)}
                </>
              )}
          </span>
        </div>
        {cartUnpricedCount > 0 && <p className="order-note">{t.unpricedNote}</p>}
      </div>

      <form className="checkout-form" onSubmit={handleSubmit}>
        <label>
          {t.deliveryAddress} *
          <textarea
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder={t.addressPlaceholder}
            rows={3}
            required
          />
        </label>

        <label>
          {t.phone} *
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={t.phonePlaceholder}
            required
          />
        </label>

        <label>
          {t.comment}
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={t.commentPlaceholder}
            rows={2}
          />
        </label>

        {error && <p className="form-error">{error}</p>}

        <button type="submit" className="btn-primary btn-full" disabled={submitting}>
          {submitting ? t.sending : t.submitOrder}
        </button>
      </form>
    </div>
  )
}
