import { supabase, supabaseAnonKey, supabaseUrl } from './supabase'

function functionUrl(name) {
  return `${supabaseUrl}/functions/v1/${name}`
}

async function parseResponse(res) {
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data.ok === false) {
    const error = new Error(data.error || 'Ошибка запроса')
    error.status = res.status
    error.code = data.code
    throw error
  }
  return data
}

export async function callShop(action, payload, { initData, user } = {}) {
  const body = {
    action,
    ...payload,
    init_data: initData || null,
  }
  if (!initData && user?.id) {
    body.user_id = user.id
    body.user = {
      id: user.id,
      username: user.username ?? null,
      first_name: user.first_name ?? null,
      last_name: user.last_name ?? null,
      photo_url: user.photo_url ?? null,
    }
  }

  const res = await fetch(functionUrl('shop'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${supabaseAnonKey}`,
    },
    body: JSON.stringify(body),
  })
  return parseResponse(res)
}

export async function callPlaceOrder(payload, { initData, user } = {}) {
  const body = {
    ...payload,
    init_data: initData || null,
  }
  if (!initData && user?.id) body.user_id = user.id

  const res = await fetch(functionUrl('place-order'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${supabaseAnonKey}`,
    },
    body: JSON.stringify(body),
  })
  return parseResponse(res)
}

export async function callAdmin(action, payload = {}) {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.access_token) {
    const error = new Error('Нужно войти в админ-панель')
    error.status = 401
    throw error
  }

  const res = await fetch(functionUrl('admin'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify({ action, ...payload }),
  })
  return parseResponse(res)
}

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'))
    reader.readAsDataURL(file)
  })
}
