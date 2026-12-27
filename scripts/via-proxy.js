/* Пускає всі запити тестів через вбудований проксі, як на iOS:
   node -r ./scripts/via-proxy.js scripts/test-moon.js */
var PROXY = process.env.UAS_PROXY || 'https://lampa-ua-proxy.treamz.me/';
var real = global.fetch;
global.fetch = function (url, init) {
  init = init || {};
  var h = new Headers(init.headers || {});
  var out = new Headers();
  h.forEach(function (v, k) {
    if (k === 'referer') out.set('X-Referer', v);
    else if (k === 'origin') out.set('X-Origin', v);
    else if (k === 'cookie') out.set('X-Cookie', v);
    else if (k === 'content-type' || k === 'accept' || k === 'x-requested-with') out.set(k, v);
  });
  var u = String(url);
  if (u.indexOf(PROXY) === 0) return real(url, init);
  /* Свій сервер API (локальний або ua-stremio.treamz.me) — напряму, як і з телефона. */
  if (/^https?:\/\/(127\.0\.0\.1|localhost)[:\/]/.test(u) || /^https:\/\/ua-stremio\.treamz\.me\//.test(u)) return real(url, init);
  return real(PROXY + '?url=' + encodeURIComponent(u), Object.assign({}, init, { headers: out }));
};
