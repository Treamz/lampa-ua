// CORS-проксі для плагіна «Українські джерела». Пускає лише відомі хости.
const ALLOW = /(^|\.)(animeon\.club|moonanime\.(net|art|vip)|mooncdn\.wtf|fenixplay\.xyz|ashdi\.vip|uakino\.[a-z]+|uaserials\.[a-z]+|uafix\.net|eneyida\.tv|klonua\.com|kinotron\.tv|anitube\.in\.ua|animeua\.club|tortuga\.[a-z]+|hdvb[a-z0-9]*\.[a-z]+|zetvideo\.net|monstro[a-z0-9]*\.[a-z]+|uacdn\.[a-z]+|themoviedb\.org)$/i;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function cors(h) {
  h.set('Access-Control-Allow-Origin', '*');
  h.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  h.set('Access-Control-Allow-Headers', '*');
  h.set('Access-Control-Expose-Headers', 'X-Set-Cookie, X-Final-Url, X-Via');
  return h;
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(new Headers()) });
    const u = new URL(req.url);
    const target = u.searchParams.get('url');
    if (!target) return new Response('ok', { headers: cors(new Headers()) });
    let t;
    try { t = new URL(target); } catch (e) { return new Response('bad url', { status: 400, headers: cors(new Headers()) }); }
    if (!/^https?:$/.test(t.protocol) || !ALLOW.test(t.hostname)) return new Response('host not allowed', { status: 403, headers: cors(new Headers()) });

    const h = new Headers();
    h.set('User-Agent', UA);
    h.set('Accept', req.headers.get('Accept') || '*/*');
    h.set('Accept-Language', 'uk-UA,uk;q=0.9,en;q=0.8');
    h.set('Referer', req.headers.get('X-Referer') || (t.origin + '/'));
    const origin = req.headers.get('X-Origin');
    if (origin) h.set('Origin', origin);
    const ct = req.headers.get('Content-Type');
    if (ct) h.set('Content-Type', ct);
    const xr = req.headers.get('X-Requested-With');
    if (xr) h.set('X-Requested-With', xr);
    const cookie = req.headers.get('X-Cookie');
    if (cookie) h.set('Cookie', cookie);

    const body = req.method === 'POST' ? await req.arrayBuffer() : undefined;
    let r = null;
    let via = 'direct';
    // Спершу через VPS: Ashdi й AniTube блокують адреси Cloudflare.
    if (env && env.VPS_URL && env.PROXY_SECRET) {
      const vh = new Headers();
      for (const k of ['Accept', 'Content-Type', 'X-Requested-With', 'X-Referer', 'X-Origin', 'X-Cookie']) {
        const v = req.headers.get(k);
        if (v) vh.set(k, v);
      }
      vh.set('X-Proxy-Secret', env.PROXY_SECRET);
      try {
        const vr = await fetch(env.VPS_URL + '?url=' + encodeURIComponent(t.toString()), { method: req.method, headers: vh, body });
        via = 'vps-' + vr.status;
        // 403 «forbidden»/«host not allowed» — це відмова самого VPS, а не сайту.
        let own = false;
        if (vr.status === 403) {
          const txt = await vr.clone().text();
          own = txt.indexOf('forbidden') === 0 || txt.indexOf('host not') === 0;
        }
        if (vr.status !== 502 && !own) { r = vr; via = 'vps'; }
      } catch (e) { via = 'vps-err'; }
    }
    if (!r) {
      try { r = await fetch(t.toString(), { method: req.method, headers: h, redirect: 'follow', body }); }
      catch (e) { return new Response('upstream error: ' + e.message, { status: 502, headers: cors(new Headers()) }); }
    }

    const out = new Headers();
    const keep = ['content-type', 'content-length', 'cache-control', 'last-modified', 'etag'];
    for (const k of keep) { const v = r.headers.get(k); if (v) out.set(k, v); }
    const vsc = r.headers.get('X-Set-Cookie');
    const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
    if (vsc) out.set('X-Set-Cookie', vsc);
    else if (sc.length) out.set('X-Set-Cookie', sc.map(c => c.split(';')[0]).join('; '));
    out.set('X-Via', via);
    out.set('X-Final-Url', r.headers.get('X-Final-Url') || r.url);
    return new Response(r.body, { status: r.status, headers: cors(out) });
  }
};
