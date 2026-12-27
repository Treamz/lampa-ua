// Публічна адреса аддона (ua-stremio.treamz.me) → контейнер на VPS.
// Адреса VPS — секрет Worker'а VPS_URL (wrangler secret put VPS_URL), у репозиторій не потрапляє.
// Редиректи /play (302 на m3u8) віддаємо як є, не переходимо за ними.
export default {
  async fetch(req, env) {
    if (!env.VPS_URL) return new Response('VPS_URL не задано', { status: 500 });
    const u = new URL(req.url);
    const target = env.VPS_URL.replace(/\/+$/, '') + u.pathname + u.search;
    const h = new Headers(req.headers);
    h.delete('host');
    h.set('X-Public-Host', u.host);
    let r;
    try {
      r = await fetch(target, { method: req.method, headers: h, redirect: 'manual' });
    } catch (e) {
      return new Response('Аддон недоступний: ' + e.message, { status: 502, headers: { 'Access-Control-Allow-Origin': '*' } });
    }
    return new Response(r.body, { status: r.status, headers: r.headers });
  }
};
