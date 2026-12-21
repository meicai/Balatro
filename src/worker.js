/* Cloudflare Worker 边缘密码门（Static Assets + run_worker_first）。
 * 用法：仓库根 wrangler.jsonc 指定 main=src/worker.js，assets.directory=./web，
 *       binding=ASSETS，run_worker_first=true（每个请求先过本 Worker，再决定是否放行静态资源）。
 * 在 Worker 的 Settings → Variables and Secrets 设置 SITE_PASSWORD（运行时 Secret）。
 * 原理：验证通过后下发 HMAC-SHA256(密码, 固定串) cookie；改密码即全员失效。
 * 密码不进仓库、不进前端代码；未配置密码时整站 503，绝不裸奔。
 * 验证通过前任何文件（含 /assets/*）都拿不到——不是前端弹窗，无法看源码绕过。
 */

const COOKIE = 'balatro_gate';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 天

const enc = new TextEncoder();

async function hmacHex(key, msg) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, enc.encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(s) {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function getCookie(request, name) {
  const h = request.headers.get('Cookie') || '';
  for (const part of h.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

function page(title, body, status) {
  const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>
  html,body{height:100%;margin:0}
  body{display:flex;align-items:center;justify-content:center;background:#111827;color:#e5e7eb;
       font-family:system-ui,"Microsoft YaHei",sans-serif}
  .card{background:#1f2937;padding:32px 36px;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.5);
        width:min(340px,86vw);text-align:center}
  h1{font-size:20px;margin:0 0 6px}
  p{font-size:13px;color:#9ca3af;margin:0 0 18px}
  input{width:100%;box-sizing:border-box;padding:10px 12px;border-radius:8px;border:1px solid #374151;
        background:#111827;color:#e5e7eb;font-size:15px;margin-bottom:12px}
  button{width:100%;padding:10px;border:0;border-radius:8px;background:#38bdf8;color:#082f49;
         font-size:15px;font-weight:700;cursor:pointer}
  button:hover{background:#7dd3fc}
  .err{color:#f87171;font-size:13px;margin:0 0 12px}
</style></head>
<body><div class="card">${body}</div></body></html>`;
  return new Response(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

function loginPage(error) {
  return page(' Balatro · 访问验证', `
    <h1>🃏 访问验证</h1>
    <p>本站为私人部署，请输入访问密码</p>
    ${error ? '<p class="err">密码错误，请重试</p>' : ''}
    <form method="POST">
      <input type="password" name="password" placeholder="访问密码" autofocus autocomplete="current-password" required>
      <button type="submit">进入</button>
    </form>`, 401);
}

export default {
  async fetch(request, env) {
    const secret = env && env.SITE_PASSWORD;
    if (!secret) {
      return page('配置错误', '<h1>⚠️ 尚未配置密码</h1><p>请在 Worker 的 Variables and Secrets 中设置 SITE_PASSWORD</p>', 503);
    }

    const token = await hmacHex(secret, 'balatro-gate-v1');

    // 已持有效 cookie → 放行，交回静态资源（静态资源同样经过这里）
    if (getCookie(request, COOKIE) === token) return env.ASSETS.fetch(request);

    // 提交密码
    if (request.method === 'POST') {
      let pw = '';
      try {
        const form = await request.formData();
        pw = String(form.get('password') || '');
      } catch (e) { /* 非表单提交按错误处理 */ }
      // 比较哈希，避免明文比较的长度/时序泄漏
      if (pw && (await sha256Hex(pw)) === (await sha256Hex(secret))) {
        const url = new URL(request.url);
        return new Response(null, {
          status: 303,
          headers: {
            Location: url.pathname + url.search,
            'Set-Cookie': `${COOKIE}=${token}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Lax`,
            'Cache-Control': 'no-store',
          },
        });
      }
      return loginPage(true);
    }

    if (request.method === 'GET' || request.method === 'HEAD') return loginPage(false);
    return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD, POST' } });
  },
};