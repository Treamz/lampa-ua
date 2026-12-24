/* Мінімальний XMLHttpRequest поверх fetch: щоб у Node пройти гілку proxyFetch, як у браузері iPhone. */
global.XMLHttpRequest = function () {
  this.h = {}; this.status = 0; this.responseText = ''; this.rh = null;
};
XMLHttpRequest.prototype.open = function (m, u) { this.m = m; this.u = u; };
XMLHttpRequest.prototype.setRequestHeader = function (k, v) {
  if (/^(referer|origin|cookie|user-agent)$/i.test(k)) throw new Error('forbidden header ' + k);
  this.h[k] = v;
};
XMLHttpRequest.prototype.getResponseHeader = function (k) { return this.rh ? this.rh.get(k) : null; };
XMLHttpRequest.prototype.abort = function () {};
XMLHttpRequest.prototype.send = function (body) {
  var x = this;
  var h = Object.assign({ Origin: 'https://lampa.mx' }, x.h);
  global.__xhrLog = (global.__xhrLog || []);
  global.__xhrLog.push(x.m + ' ' + decodeURIComponent(x.u).slice(0, 140));
  fetch(x.u, { method: x.m, headers: h, body: body || undefined }).then(function (r) {
    x.status = r.status; x.rh = r.headers;
    if (!r.headers.get('access-control-allow-origin')) { x.status = 0; return x.onerror && x.onerror(); }
    return r.text().then(function (t) { x.responseText = t; x.onload && x.onload(); });
  }, function () { x.onerror && x.onerror(); });
};
