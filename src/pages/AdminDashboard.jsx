/* eslint-disable react-hooks/set-state-in-effect -- загрузка данных при монтировании, setState после await (ложное срабатывание компилятора) */
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import './admin-shared.css'
import './AdminDashboard.css'

export default function AdminDashboard() {
  const navigate = useNavigate()
  const [stats, setStats] = useState({
    products: 0,
    orders: 0,
    pendingOrders: 0,
    unpricedOrders: 0,
  })
  const [loading, setLoading] = useState(true)

  async function loadStats() {
    try {
      const [products, orders, pendingOrders, unpricedOrders] = await Promise.all([
        supabase.from('products').select('id', { count: 'exact', head: true }),
        supabase.from('orders').select('id', { count: 'exact', head: true }),
        supabase.from('orders').select('id', { count: 'exact', head: true }).eq('status', 'new'),
        supabase.from('orders').select('id', { count: 'exact', head: true }).eq('pricing_status', 'pending_confirmation'),
      ])

      setStats({
        products: products.count || 0,
        orders: orders.count || 0,
        pendingOrders: pendingOrders.count || 0,
        unpricedOrders: unpricedOrders.count || 0,
      })
    } catch (error) {
      console.error('Error loading stats:', error)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadStats()
     
  }, [])

  async function handleLogout() {
    await supabase.auth.signOut()
    navigate('/admin/login')
  }

  if (loading) {
    return <div className="admin-dashboard">Загрузка...</div>
  }

  return (
    <div className="admin-dashboard">
      <header className="admin-header">
        <h1>Админ-панель</h1>
        <button onClick={handleLogout} className="btn-logout">Выйти</button>
      </header>

      <div className="stats-grid">
        <div className="stat-card">
          <h3>Товары</h3>
          <p className="stat-value">{stats.products}</p>
          <button onClick={() => navigate('/admin/products')}>Управление</button>
        </div>
        <div className="stat-card">
          <h3>Заказы</h3>
          <p className="stat-value">{stats.orders}</p>
          <button onClick={() => navigate('/admin/orders')}>Управление</button>
        </div>
        <div className="stat-card pending">
          <h3>Новые заказы</h3>
          <p className="stat-value">{stats.pendingOrders}</p>
          <button onClick={() => navigate('/admin/orders')}>Обработать</button>
        </div>
        <div className="stat-card pending">
          <h3>Уточнить цену</h3>
          <p className="stat-value">{stats.unpricedOrders}</p>
          <button onClick={() => navigate('/admin/orders')}>Посмотреть</button>
        </div>
      </div>
    </div>
  )
}
