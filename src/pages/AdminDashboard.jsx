/* eslint-disable react-hooks/set-state-in-effect -- загрузка данных при монтировании, setState после await (ложное срабатывание компилятора) */
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { callAdmin } from '../lib/api'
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
      const { stats: next } = await callAdmin('stats')
      setStats({
        products: next.products || 0,
        orders: next.orders || 0,
        pendingOrders: next.pendingOrders || 0,
        unpricedOrders: next.unpricedOrders || 0,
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
