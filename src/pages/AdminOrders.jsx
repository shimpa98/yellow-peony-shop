 
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import './admin-shared.css'
import './AdminOrders.css'

const STATUS = [
  { value: 'new', label: 'Новый' },
  { value: 'processing', label: 'В обработке' },
  { value: 'delivering', label: 'Доставляется' },
  { value: 'completed', label: 'Выполнен' },
  { value: 'cancelled', label: 'Отменён' },
]
const STATUS_LABEL = Object.fromEntries(STATUS.map((s) => [s.value, s.label]))

function clientName(client, userId) {
  const name = [client?.first_name, client?.last_name].filter(Boolean).join(' ').trim()
  return name || (client?.username ? `@${client.username}` : `TG ${userId ?? '—'}`)
}

function formatMoney(value) {
  if (value == null) return null
  return `${Number(value) % 1 === 0 ? Number(value) : Number(value).toFixed(2)} BYN`
}

export default function AdminOrders() {
  const navigate = useNavigate()
  const [orders, setOrders] = useState([])
  const [clients, setClients] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [editing, setEditing] = useState(null)

  useEffect(() => {
    async function load() {
      setLoading(true)
      const [ordersRes, usersRes] = await Promise.all([
        supabase.from('orders').select('*').order('created_at', { ascending: false }),
        supabase.from('users').select('telegram_id, username, first_name, last_name, phone, photo_url'),
      ])
      if (ordersRes.error) setError(ordersRes.error.message)
      setOrders(ordersRes.data ?? [])
      setClients(Object.fromEntries((usersRes.data ?? []).map((c) => [String(c.telegram_id), c])))
      setLoading(false)
    }
    load()
  }, [])

  // фильтр: статус + поиск (клиент/телефон/адрес/товар/#id) + диапазон дат
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false
      const day = (o.created_at || '').slice(0, 10)
      if (dateFrom && day < dateFrom) return false
      if (dateTo && day > dateTo) return false
      if (!q) return true
      const c = clients[String(o.user_id)] ?? {}
      const hay = [
        o.id,
        String(o.user_id),
        c.username,
        c.first_name,
        c.last_name,
        c.phone,
        o.delivery_address,
        o.phone,
        ...(Array.isArray(o.items) ? o.items.map((i) => i.name) : []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return hay.includes(q)
    })
  }, [orders, clients, statusFilter, search, dateFrom, dateTo])

  const filteredSum = filtered.reduce((sum, o) => sum + Number(o.total || 0), 0)
  const pendingPriceCount = filtered.filter((o) => o.pricing_status === 'pending_confirmation').length
  const countByStatus = useMemo(() => {
    const map = {}
    for (const o of orders) map[o.status] = (map[o.status] ?? 0) + 1
    return map
  }, [orders])

  async function handleUpdate(orderId, fields) {
    const { error } = await supabase.from('orders').update(fields).eq('id', orderId)
    if (error) throw error
    setEditing(null)
    setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, ...fields } : o)))
  }

  if (loading) return <div className="admin-page">Загрузка...</div>

  return (
    <div className="admin-page admin-orders">
      <header className="admin-header">
        <div>
          <h1>Управление заказами</h1>
          <p className="admin-subtitle">Всего заказов: {orders.length}</p>
        </div>
        <button type="button" onClick={() => navigate('/admin')} className="btn-back">← Назад</button>
      </header>

      {error && <div className="admin-error">{error}</div>}

      <div className="admin-toolbar admin-filters">
        <button
          type="button"
          className={`admin-chip${statusFilter === 'all' ? ' active' : ''}`}
          onClick={() => setStatusFilter('all')}
        >
          Все · {orders.length}
        </button>
        {STATUS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            className={`admin-chip${statusFilter === value ? ' active' : ''}`}
            onClick={() => setStatusFilter(value)}
          >
            {label} · {countByStatus[value] ?? 0}
          </button>
        ))}
      </div>

      <div className="admin-toolbar admin-filters-row">
        <input
          className="admin-input admin-search"
          placeholder="Поиск: клиент, телефон, адрес, товар, #id…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <label className="admin-date">
          с
          <input type="date" className="admin-input" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
        </label>
        <label className="admin-date">
          по
          <input type="date" className="admin-input" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        </label>
        {(search || dateFrom || dateTo) && (
          <button
            type="button"
            className="admin-btn-ghost"
            onClick={() => { setSearch(''); setDateFrom(''); setDateTo('') }}
          >
            Сбросить
          </button>
        )}
      </div>

      <p className="admin-stats">
        Найдено: <strong>{filtered.length}</strong>
        {' · Сумма: '}
        <strong>{formatMoney(filteredSum) ?? '0 BYN'}</strong>
        {pendingPriceCount > 0 && <> · уточнить цену: <strong>{pendingPriceCount}</strong></>}
      </p>

      <div className="orders-list">
        {filtered.length === 0 && (
          <div className="admin-empty">Заказов по фильтру нет</div>
        )}

        {filtered.map((order) => {
          const client = clients[String(order.user_id)] ?? {}
          const unpriced = order.pricing_status === 'pending_confirmation' || order.has_unpriced_items
          const items = Array.isArray(order.items) ? order.items : []

          return (
            <div key={order.id} className="order-card">
              <div className="order-header">
                <div className="order-info">
                  <span className="order-id">#{order.id.slice(0, 8)}</span>
                  <span className="order-date">
                    {new Date(order.created_at).toLocaleString('ru-RU', { dateStyle: 'long', timeStyle: 'short' })}
                  </span>
                </div>
                <span className={`a-status ${order.status}`}>
                  {STATUS_LABEL[order.status] || order.status}
                </span>
              </div>

              <div className="order-client">
                <strong>Клиент:</strong> {clientName(client, order.user_id)}
                {client?.username && <span className="order-username"> · @{client.username}</span>}
                <span className="order-tgid"> · TG {order.user_id}</span>
                {(client?.phone || order.phone) && (
                  <span className="order-phone-line">
                    {' · '}
                    <a href={`tel:${order.phone || client?.phone}`}>{order.phone || client?.phone}</a>
                  </span>
                )}
              </div>

              <table className="order-items">
                <thead>
                  <tr>
                    <th>Товар</th>
                    <th>Кол-во</th>
                    <th>Цена</th>
                    <th>Сумма</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((it, i) => {
                    const sum = it.price != null ? it.price * it.quantity : null
                    return (
                      <tr key={i}>
                        <td className="oi-name">{it.name}</td>
                        <td className="oi-qty">× {it.quantity}</td>
                        <td className="oi-price">{it.price != null ? formatMoney(it.price) : 'по запросу'}</td>
                        <td className="oi-sum">{sum != null ? formatMoney(sum) : '—'}</td>
                      </tr>
                    )
                  })}
                  {items.length === 0 && (
                    <tr><td colSpan={4} className="oi-empty">Состав заказа пуст</td></tr>
                  )}
                </tbody>
              </table>

              {order.delivery_address && (
                <div className="order-line"><strong>Адрес:</strong> {order.delivery_address}</div>
              )}
              {order.comment && (
                <div className="order-line"><strong>Комментарий клиента:</strong> {order.comment}</div>
              )}
              {order.admin_comment && (
                <div className="order-admin-comment">
                  <strong>Сообщение клиенту:</strong> {order.admin_comment}
                </div>
              )}

              <div className="order-total-row">
                <span>Итого{unpriced ? ' (предварительно)' : ''}:</span>
                <span className="order-total-value">
                  {unpriced && 'от '}{formatMoney(order.total) ?? 'по запросу'}
                </span>
                {unpriced && <span className="a-status pending">уточнить цену</span>}
              </div>

              <button type="button" onClick={() => setEditing(order)} className="admin-btn-primary btn-update">
                Изменить статус
              </button>
            </div>
          )
        })}
      </div>

      {editing && (
        <OrderStatusModal
          order={editing}
          onUpdate={handleUpdate}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

function OrderStatusModal({ order, onUpdate, onClose }) {
  const [status, setStatus] = useState(order.status)
  const [adminComment, setAdminComment] = useState(order.admin_comment || '')
  const [saving, setSaving] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setSaving(true)
    try {
      await onUpdate(order.id, { status, admin_comment: adminComment })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Заказ #{order.id.slice(0, 8)}</h2>
        <form onSubmit={handleSubmit}>
          <label>
            Статус
            <select
              className="admin-select"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              {STATUS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </label>
          <label>
            Комментарий для клиента (виден в профиле)
            <textarea
              className="admin-textarea"
              value={adminComment}
              onChange={(e) => setAdminComment(e.target.value)}
              rows={3}
              placeholder="Например: Заказ будет доставлен завтра с 10:00 до 12:00"
            />
          </label>
          <div className="modal-actions">
            <button type="button" className="btn-back" onClick={onClose}>Отмена</button>
            <button type="submit" className="admin-btn-primary" disabled={saving}>
              {saving ? 'Сохранение…' : 'Сохранить'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
