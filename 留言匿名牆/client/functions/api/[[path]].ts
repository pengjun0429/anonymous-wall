const WORKER_URL = 'https://anonymous-wall.pengjun0429.workers.dev'

export async function onRequest(context: EventContext<unknown, never, Record<string, unknown>>) {
  const url = new URL(context.request.url)
  const targetUrl = `${WORKER_URL}${url.pathname}${url.search}`

  const init: RequestInit = {
    method: context.request.method,
    headers: context.request.headers,
    redirect: 'manual',
  }

  if (context.request.method !== 'GET' && context.request.method !== 'HEAD') {
    init.body = context.request.body
  }

  const res = await fetch(targetUrl, init)

  if (res.status >= 300 && res.status < 400) {
    const location = res.headers.get('Location')
    const cookie = res.headers.get('Set-Cookie')
    const headers: Record<string, string> = { Location: location || '/' }
    if (cookie) headers['Set-Cookie'] = cookie
    return new Response(null, { status: res.status, headers })
  }

  return res
}
