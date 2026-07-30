export async function onRequest(context) {
  const { request, env, waitUntil } = context;
  const url = new URL(request.url);
  const path = url.pathname;

  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };

  if (request.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const cookie = parseCookie(request.headers.get('Cookie') || '');
  const session = cookie.sid ? await getSession(cookie.sid, env) : null;

  if (path === '/api/auth/google') {
    const params = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: `${env.APP_URL}/api/auth/callback`,
      response_type: 'code',
      scope: 'openid email profile',
    });
    return Response.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`, 302);
  }

  if (path === '/api/auth/callback') {
    try {
      const code = url.searchParams.get('code');
      if (!code) return jsonResponse({ error: '缺少授權碼' }, 400);

      const redirectUri = `${env.APP_URL}/api/auth/callback`;
      const body = new URLSearchParams();
      body.set('code', code);
      body.set('client_id', env.GOOGLE_CLIENT_ID);
      body.set('client_secret', env.GOOGLE_CLIENT_SECRET);
      body.set('redirect_uri', redirectUri);
      body.set('grant_type', 'authorization_code');

      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body
      });
      const tokens = await tokenRes.json();
      if (!tokens.access_token) {
        return jsonResponse({ error: '取得 token 失敗', detail: tokens }, 400);
      }

      const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: { Authorization: `Bearer ${tokens.access_token}` }
      });
      const user = await userRes.json();
      if (!user.email) {
        return jsonResponse({ error: '取得使用者資訊失敗', detail: user }, 400);
      }

      const sid = generateCode(32);
      const expiresAt = Date.now() + 86400000;
      await env.DB.prepare(
        'INSERT INTO sessions (sid, email, name, picture, expires_at) VALUES (?, ?, ?, ?, ?)'
      ).bind(sid, user.email, user.name, user.picture, expiresAt).run();

      return new Response(null, {
        status: 302,
        headers: {
          'Location': env.APP_URL,
          'Set-Cookie': `sid=${sid}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=86400`,
          ...corsHeaders
        }
      });
    } catch (err) {
      return jsonResponse({ error: err.message, stack: err.stack }, 500);
    }
  }

  if (path === '/api/auth/me') {
    if (!session) return jsonResponse(null, 200, corsHeaders);
    return jsonResponse({ email: session.email, name: session.name, picture: session.picture }, 200, corsHeaders);
  }

  if (path === '/api/auth/logout') {
    if (cookie.sid) {
      await env.DB.prepare('DELETE FROM sessions WHERE sid = ?').bind(cookie.sid).run();
    }
    return jsonResponse({ success: true }, 200, {
      ...corsHeaders,
      'Set-Cookie': 'sid=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0'
    });
  }

  if (path.startsWith('/api/')) {
    if (path === '/api/shorten' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      let { targetUrl, customCode } = body;

      if (!targetUrl) return jsonResponse({ error: '請提供目標網址 (targetUrl)' }, 400, corsHeaders);
      if (!/^https?:\/\//i.test(targetUrl)) targetUrl = 'https://' + targetUrl;

      if (customCode) {
        if (!session) return jsonResponse({ error: '請先登入 Google 方可自訂短碼' }, 401, corsHeaders);
        const existing = await env.DB.prepare('SELECT code FROM urls WHERE code = ?').bind(customCode.trim()).first();
        if (existing) return jsonResponse({ error: '自訂短碼已被佔用' }, 409, corsHeaders);
      }

      const code = customCode ? customCode.trim() : generateCode(6);
      const createdAt = new Date().toISOString();
      const createdBy = session ? session.email : null;
      const expiresAt = customCode ? null : new Date(Date.now() + 100 * 24 * 60 * 60 * 1000).toISOString();

      await env.DB.prepare(
        'INSERT INTO urls (code, target_url, created_at, clicks, created_by, expires_at) VALUES (?, ?, ?, 0, ?, ?)'
      ).bind(code, targetUrl, createdAt, createdBy, expiresAt).run();

      return jsonResponse({ success: true, code, shortUrl: `${url.origin}/${code}`, targetUrl }, 201, corsHeaders);
    }

    if (path === '/api/lookup' && request.method === 'GET') {
      const code = url.searchParams.get('code');
      if (!code) return jsonResponse({ error: '缺少短碼參數 (code)' }, 400, corsHeaders);

      const row = await env.DB.prepare(
        "SELECT code, target_url AS targetUrl, clicks FROM urls WHERE code = ? AND (expires_at IS NULL OR expires_at > datetime('now'))"
      ).bind(code.trim()).first();

      if (!row) return jsonResponse({ error: '短碼不存在或已過期' }, 404, corsHeaders);
      return jsonResponse({ code: row.code, targetUrl: row.targetUrl, clicks: row.clicks }, 200, corsHeaders);
    }

    if (path === '/api/my-urls' && request.method === 'GET') {
      if (!session) return jsonResponse({ error: '請先登入' }, 401, corsHeaders);
      const { results } = await env.DB.prepare(
        "SELECT code, target_url AS targetUrl, clicks, created_at AS createdAt FROM urls WHERE created_by = ? AND (expires_at IS NULL OR expires_at > datetime('now')) ORDER BY created_at DESC"
      ).bind(session.email).all();
      return jsonResponse(results || [], 200, corsHeaders);
    }

    if (path === '/api/delete' && request.method === 'DELETE') {
      if (!session) return jsonResponse({ error: '請先登入' }, 401, corsHeaders);
      const code = url.searchParams.get('code');
      if (!code) return jsonResponse({ error: '缺少短碼參數 (code)' }, 400, corsHeaders);
      await env.DB.prepare('DELETE FROM urls WHERE code = ?').bind(code).run();
      return jsonResponse({ success: true, message: `已刪除 /${code}` }, 200, corsHeaders);
    }

    return jsonResponse({ error: 'API 路由不存在' }, 404, corsHeaders);
  }

  if (path === '/terms' || path === '/privacy') {
    return new Response(legalPages[path], { headers: { 'Content-Type': 'text/html;charset=UTF-8' } });
  }

  const shortCode = path.slice(1);
  if (shortCode && request.method === 'GET') {
    const record = await env.DB.prepare(
      "SELECT target_url FROM urls WHERE code = ? AND (expires_at IS NULL OR expires_at > datetime('now'))"
    ).bind(shortCode).first();

    if (record && record.target_url) {
      const updateQuery = env.DB.prepare('UPDATE urls SET clicks = clicks + 1 WHERE code = ?').bind(shortCode).run();
      if (waitUntil) waitUntil(updateQuery);
      else await updateQuery;
      return Response.redirect(record.target_url, 302);
    }
  }

  return context.next();
}

function parseCookie(cookieStr) {
  const obj = {};
  cookieStr.split(';').forEach(pair => {
    const [k, v] = pair.trim().split('=');
    if (k) obj[k.trim()] = (v || '').trim();
  });
  return obj;
}

async function getSession(sid, env) {
  if (!sid) return null;
  try {
    const row = await env.DB.prepare(
      'SELECT email, name, picture, expires_at FROM sessions WHERE sid = ?'
    ).bind(sid).first();
    if (!row) return null;
    if (Date.now() > row.expires_at) {
      await env.DB.prepare('DELETE FROM sessions WHERE sid = ?').bind(sid).run();
      return null;
    }
    return { email: row.email, name: row.name, picture: row.picture };
  } catch { return null; }
}

function jsonResponse(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json;charset=UTF-8', ...headers }
  });
}

function generateCode(length = 6) {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let result = '';
  for (let i = 0; i < length; i++) result += chars.charAt(Math.floor(Math.random() * chars.length));
  return result;
}

const legalPages = {
  '/terms': `<!DOCTYPE html><html lang="zh-TW"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>服務條款 — SHRT.URL</title><style>body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#090a0f;color:#eef1f8;max-width:720px;margin:0 auto;padding:2rem 1.5rem;line-height:1.8}h1{font-size:1.8rem;font-weight:700;margin-bottom:0.5rem;background:linear-gradient(135deg,#6366f1,#a78bfa);-webkit-background-clip:text;-webkit-text-fill-color:transparent}h2{font-size:1.15rem;margin-top:2rem;margin-bottom:0.5rem;color:#818cf8}p{color:#8892a8;margin-bottom:0.8rem;font-size:0.92rem}ul{color:#8892a8;padding-left:1.2rem;font-size:0.92rem}li{margin-bottom:0.4rem}hr{border:none;border-top:1px solid rgba(255,255,255,0.05);margin:2rem 0}.back{display:inline-block;margin-top:1rem;color:#6366f1;text-decoration:none;font-size:0.9rem}.back:hover{text-decoration:underline}</style></head><body><a href="/" class="back">← 返回首頁</a><h1>服務條款</h1><p>最後更新：2026 年 7 月</p><hr><h2>1. 服務說明</h2><p>SHRT.URL 提供網址縮短服務（以下簡稱「本服務」）。使用本服務即表示您同意本條款。</p><h2>2. 使用規範</h2><p>您同意不會利用本服務進行以下行為：</p><ul><li>散佈惡意軟體、釣魚網站或任何違法內容</li><li>將短網址用於垃圾訊息、詐騙或不當行銷</li><li>侵犯他人智慧財產權或隱私權</li><li>規避內容審查或從事任何違反適用法律的活動</li></ul><h2>3. 內容責任</h2><p>本服務僅提供網址轉址功能，不審查、不承擔任何經由短網址連結至之目標內容的責任。使用者須自行對所建立的短網址內容負責。</p><h2>4. 免責聲明</h2><p>本服務以「現狀」提供，不保證服務的持續可用性、安全性或無錯誤。我們有權隨時修改、暫停或終止服務，恕不另行通知。</p><h2>5. 資料儲存與過期</h2><p>未登入使用者建立的短網址將於 100 天後自動刪除。登入後建立的自訂短碼不會過期，但我們保留隨時清理不當內容的權利。</p><h2>6. 條款變更</h2><p>我們保留隨時修改本條款的權利。變更後繼續使用本服務即視為同意更新後的條款。</p><hr><p style="text-align:center;font-size:0.8rem;color:#383f52">Copyright &copy; 2026 網址簡化-URL-Shortener. All Rights Reserved.</p></body></html>`,
  '/privacy': `<!DOCTYPE html><html lang="zh-TW"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>隱私權政策 — SHRT.URL</title><style>body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#090a0f;color:#eef1f8;max-width:720px;margin:0 auto;padding:2rem 1.5rem;line-height:1.8}h1{font-size:1.8rem;font-weight:700;margin-bottom:0.5rem;background:linear-gradient(135deg,#6366f1,#a78bfa);-webkit-background-clip:text;-webkit-text-fill-color:transparent}h2{font-size:1.15rem;margin-top:2rem;margin-bottom:0.5rem;color:#818cf8}p{color:#8892a8;margin-bottom:0.8rem;font-size:0.92rem}ul{color:#8892a8;padding-left:1.2rem;font-size:0.92rem}li{margin-bottom:0.4rem}hr{border:none;border-top:1px solid rgba(255,255,255,0.05);margin:2rem 0}.back{display:inline-block;margin-top:1rem;color:#6366f1;text-decoration:none;font-size:0.9rem}.back:hover{text-decoration:underline}</style></head><body><a href="/" class="back">← 返回首頁</a><h1>隱私權政策</h1><p>最後更新：2026 年 7 月</p><hr><h2>1. 我們收集的資料</h2><p>當您使用本服務時，我們可能收集以下資訊：</p><ul><li><strong>帳號資訊：</strong>登入 Google 後，我們會取得您的電子郵件、姓名及大頭貼，用於識別您的身份及顯示建立者資訊。</li><li><strong>使用資料：</strong>您建立的短網址（包含目標網址、短碼、建立時間、點擊次數）。</li><li><strong>技術資料：</strong>透過 Cloudflare 服務，我們可能取得基本的請求資訊（如 IP 位址、瀏覽器類型），這些資料由 Cloudflare 處理，詳情請參閱 Cloudflare 的隱私權政策。</li></ul><h2>2. 資料儲存</h2><p>您的資料儲存於 Cloudflare D1 資料庫（APAC 區域）。未登入使用者的短網址將於 100 天後自動刪除。我們不會將您的個人資料出售或分享給第三方。</p><h2>3. Cookie</h2><p>本服務使用必要的 Session Cookie 來維持登入狀態。我們不使用第三方追蹤 Cookie。</p><h2>4. 資料安全</h2><p>我們採取合理的技術措施保護您的資料安全，包括使用 HTTPS 加密傳輸及安全的 Session 管理機制。</p><h2>5. 您的權利</h2><p>您可以隨時要求刪除您的帳號資料。登入後可透過「我的短碼」功能自行刪除已建立的短網址，或透過登出清除 Session。</p><h2>6. 聯絡我們</h2><p>如有任何隱私相關問題，請透過 GitHub Issues 與我們聯繫。</p><hr><p style="text-align:center;font-size:0.8rem;color:#383f52">Copyright &copy; 2026 網址簡化-URL-Shortener. All Rights Reserved.</p></body></html>`
};
