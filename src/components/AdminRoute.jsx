import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { callAdmin } from '../lib/api'

export default function AdminRoute({ children }) {
  const navigate = useNavigate()
  const [allowed, setAllowed] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function checkAuth() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        navigate('/admin/login')
        return
      }
      try {
        await callAdmin('me')
        if (!cancelled) setAllowed(true)
      } catch {
        await supabase.auth.signOut()
        if (!cancelled) navigate('/admin/login')
      }
    }

    checkAuth()
    return () => {
      cancelled = true
    }
  }, [navigate])

  if (!allowed) return null
  return children
}
