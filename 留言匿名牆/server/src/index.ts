import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { nanoid } from 'nanoid'

type Bindings = {
  DB: D1Database
  GOOGLE_CLIENT_ID: string
  GOOGLE_CLIENT_SECRET: string
  APP_URL?: string
}

const app = new Hono<{ Bindings: Bindings }>()

app.use('/*', cors())

function base64UrlDecode(str: string): string {
  str = str.replace(/-/g, '+').replace(/_/g, '/')
  while (str.length % 4) str += '='
  return atob(str)
}

function randomString(length: number): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  const array = new Uint8Array(length)
  crypto.getRandomValues(array)
  return Array.from(array).map(b => chars[b % chars.length]).join('')
}

async function sha256(str: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str))
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('')
}

function getCookie(req: Request, name: string): string | null {
  const cookie = req.headers.get('Cookie')
  if (!cookie) return null
  for (const part of cookie.split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === name) return v.join('=')
  }
  return null
}

async function getUser(env: Bindings, req: Request) {
  const sessionToken = getCookie(req, 'session')
  if (!sessionToken) return null
  const hash = await sha256(sessionToken)
  const session = await env.DB.prepare('SELECT user_id FROM sessions WHERE id = ?').bind(hash).first<{ user_id: string }>()
  if (!session) return null
  return env.DB.prepare('SELECT id, name, email, avatar FROM users WHERE id = ?').bind(session.user_id).first<{ id: string; name: string; email: string; avatar: string | null }>()
}

app.get('/api/auth/google', async (c) => {
  const state = randomString(32)
  const origin = c.env.APP_URL || new URL(c.req.url).origin
  const redirectUri = `${origin}/api/auth/google/callback`

  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.searchParams.set('client_id', c.env.GOOGLE_CLIENT_ID)
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', 'openid email profile')
  url.searchParams.set('state', state)
  url.searchParams.set('access_type', 'offline')

  return new Response(null, {
    status: 302,
    headers: {
      Location: url.toString(),
      'Set-Cookie': `oauth_state=${state}; HttpOnly; SameSite=Lax; Path=/; Max-Age=300; Secure`,
    },
  })
})

app.get('/api/auth/google/callback', async (c) => {
  const code = c.req.query('code')
  const state = c.req.query('state')
  const storedState = getCookie(c.req.raw, 'oauth_state')

  if (!code || !state || state !== storedState) {
    return c.redirect('/?error=auth_failed')
  }

  const origin = c.env.APP_URL || new URL(c.req.url).origin
  const redirectUri = `${origin}/api/auth/google/callback`

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: c.env.GOOGLE_CLIENT_ID,
      client_secret: c.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  })

  const tokens: any = await tokenRes.json()
  if (!tokens.id_token) {
    return c.redirect('/?error=auth_failed')
  }

  const payload = JSON.parse(base64UrlDecode(tokens.id_token.split('.')[1]))

  if (payload.aud !== c.env.GOOGLE_CLIENT_ID) return c.redirect('/?error=auth_failed')
  if (payload.iss !== 'accounts.google.com' && payload.iss !== 'https://accounts.google.com') return c.redirect('/?error=auth_failed')
  if (payload.exp < Math.floor(Date.now() / 1000)) return c.redirect('/?error=auth_failed')

  const { sub: googleId, email, name, picture } = payload

  let user = await c.env.DB.prepare('SELECT id FROM users WHERE google_id = ?').bind(googleId).first<{ id: string }>()

  if (user) {
    await c.env.DB.prepare('UPDATE users SET name = ?, email = ?, avatar = ? WHERE google_id = ?')
      .bind(name, email, picture || null, googleId).run()
  } else {
    const userId = nanoid(12)
    await c.env.DB.prepare('INSERT INTO users (id, google_id, email, name, avatar, created_at) VALUES (?, ?, ?, ?, ?, datetime("now"))')
      .bind(userId, googleId, email, name, picture || null).run()
    user = { id: userId }
  }

  const sessionToken = randomString(48)
  const sessionHash = await sha256(sessionToken)
  await c.env.DB.prepare('INSERT INTO sessions (id, user_id, created_at) VALUES (?, ?, datetime("now"))')
    .bind(sessionHash, user.id).run()

  const redirectHeaders = new Headers({ Location: '/' })
  redirectHeaders.append('Set-Cookie', `session=${sessionToken}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${86400 * 30}; Secure`)
  redirectHeaders.append('Set-Cookie', `oauth_state=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`)
  return new Response(null, { status: 302, headers: redirectHeaders })
})

app.get('/api/auth/me', async (c) => {
  const user = await getUser(c.env, c.req.raw)
  return c.json(user)
})

app.post('/api/auth/logout', async (c) => {
  const sessionToken = getCookie(c.req.raw, 'session')
  if (sessionToken) {
    const hash = await sha256(sessionToken)
    await c.env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(hash).run()
  }
  return new Response('OK', {
    status: 200,
    headers: {
      'Set-Cookie': 'session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0; Secure',
    },
  })
})

app.post('/api/rooms', async (c) => {
  const { name } = await c.req.json<{ name: string }>()
  if (!name?.trim()) {
    return c.json({ error: '請輸入房間名稱' }, 400)
  }

  const id = nanoid(10)
  const adminToken = nanoid(24)
  const adminTokenHash = await sha256(adminToken)

  await c.env.DB.prepare(
    'INSERT INTO rooms (id, name, admin_token_hash, created_at) VALUES (?, ?, ?, datetime("now"))'
  ).bind(id, name.trim(), adminTokenHash).run()

  return c.json({ id, name: name.trim(), adminToken, createdAt: new Date().toISOString() }, 201)
})

app.get('/api/rooms/:id', async (c) => {
  const { id } = c.req.param()
  const room = await c.env.DB.prepare('SELECT id, name, created_at FROM rooms WHERE id = ?').bind(id).first<{ id: string; name: string; created_at: string }>()

  if (!room) {
    return c.json({ error: '房間不存在' }, 404)
  }

  const { count } = await c.env.DB.prepare('SELECT COUNT(*) as count FROM messages WHERE room_id = ?').bind(id).first<{ count: number }>()!

  return c.json({ id: room.id, name: room.name, messageCount: count, createdAt: room.created_at })
})

app.get('/api/rooms/:id/messages', async (c) => {
  const { id } = c.req.param()
  const room = await c.env.DB.prepare('SELECT id FROM rooms WHERE id = ?').bind(id).first()
  if (!room) {
    return c.json({ error: '房間不存在' }, 404)
  }

  const { results } = await c.env.DB.prepare(
    'SELECT id, content, created_at FROM messages WHERE room_id = ? ORDER BY created_at DESC LIMIT 200'
  ).bind(id).all<{ id: string; content: string; created_at: string }>()

  return c.json(results.map(r => ({ id: r.id, content: r.content, createdAt: r.created_at })))
})

app.post('/api/rooms/:id/messages', async (c) => {
  const { id } = c.req.param()
  const { content } = await c.req.json<{ content: string }>()

  if (!content?.trim()) {
    return c.json({ error: '留言內容不能為空' }, 400)
  }

  const room = await c.env.DB.prepare('SELECT id FROM rooms WHERE id = ?').bind(id).first()
  if (!room) {
    return c.json({ error: '房間不存在' }, 404)
  }

  const messageId = nanoid(12)
  await c.env.DB.prepare(
    'INSERT INTO messages (id, room_id, content, created_at) VALUES (?, ?, ?, datetime("now"))'
  ).bind(messageId, id, content.trim()).run()

  return c.json({ id: messageId, content: content.trim(), createdAt: new Date().toISOString() }, 201)
})

app.delete('/api/rooms/:id/messages/:messageId', async (c) => {
  const { id, messageId } = c.req.param()
  const { adminToken } = await c.req.json<{ adminToken: string }>()

  if (!adminToken) {
    return c.json({ error: '需要管理員權限' }, 401)
  }

  const room = await c.env.DB.prepare('SELECT id, admin_token_hash FROM rooms WHERE id = ?').bind(id).first<{ id: string; admin_token_hash: string }>()
  if (!room) {
    return c.json({ error: '房間不存在' }, 404)
  }

  const tokenHash = await sha256(adminToken)

  if (tokenHash !== room.admin_token_hash) {
    return c.json({ error: '管理員權限驗證失敗' }, 403)
  }

  await c.env.DB.prepare('DELETE FROM messages WHERE id = ? AND room_id = ?').bind(messageId, id).run()

  return c.json({ success: true })
})

export default app
