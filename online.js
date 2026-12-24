/* Українські джерела для Lampa.
   Один файл, ES5, без збірки. AnimeON (власний API) і вісім сайтів на DLE
   (UAKino, UASerials, UAFlix, Eneyida, UAFilm, Kinotron, AniTube, AnimeUA)
   через спільний DLE-рушій: пошук → сторінка → плейлист/плеєри → серії.
   Потік: Ashdi / Moon / Fenix / PlayerJS → прямий m3u8/mp4, інакше iframe як запасний варіант. */
(function (root) {
  'use strict';

  var VERSION = '1.2.0';
  var UA = 'Mozilla/5.0';
  var TIMEOUT = 20000;
  var CACHE_TTL = 20 * 60 * 1000;
  var CACHE_MAX = 40;
  var SETTINGS_ID = 'ua_sources';
  var ANIMEON = 'https://animeon.club';
  var MOON = 'https://moonanime.net';
  var FENIX = 'https://fenixplay.xyz';
  var ASHDI = 'https://ashdi.vip';
  /* Запасні сталі Moon з розбору сторінки. Жива сторінка крутить зсув і ключ,
     тому спершу читаємо їх зі скрипта, а ці лишаємо запасним варіантом. */
  var MOON_FALLBACK = {
    start: 10939,
    end: 10971,
    key: 'fx2tEm9pZTJAzS8Y0kcbjztq77XON1tA/rK/FcL1BA4='
  };
  var PLAYER_RANK = { Ashdi: 1, Moon: 2, Fenix: 3 };
  /* Спільний конфіг джерел. engine: 'animeon' — власний API, 'dle' — спільний DLE-рушій.
     Відмінності сайтів задаються полями, а не окремими парсерами:
       mirrors   — запасні адреси, якщо основна не відповідає (мережева помилка);
       hostRe    — які домени вважати «своїми» (сайт переїжджає між доменами);
       linkRe    — шлях картки, якщо він не у форматі DLE «/123-nazva.html»;
       searchPath— GET-пошук замість стандартного POST /index.php?do=search;
       anime     — аніме-джерело (для підказки в списку);
       login     — серії бувають лише для залогінених: можна вказати cookie в налаштуваннях;
       geo       — сайт показує плеєр лише з українського IP. */
  var SOURCES = [
    { id: 'animeon', name: 'AnimeON', host: ANIMEON, engine: 'animeon', anime: true, descr: 'Аніме українською: пошук, озвучки, серії' },
    { id: 'uakino', name: 'UAKino', host: 'https://uakino.best', engine: 'dle', hostRe: /(^|\.)uakino\.[a-z]+$/i, geo: true, descr: 'Фільми, серіали, мультфільми' },
    { id: 'uaserials', name: 'UASerials', host: 'https://uaserials.pro', engine: 'dle', mirrors: ['https://uaserials.my'], hostRe: /(^|\.)uaserials\.[a-z]+$/i, geo: true, descr: 'Серіали й фільми' },
    { id: 'uaflix', name: 'UAFlix', host: 'https://uafix.net', engine: 'dle', hostRe: /(^|\.)uafi?x\.[a-z]+$/i, linkRe: /^\/(?!page\/|tags\/|xfsearch\/|user\/|index|top-)[a-z-]+\/[a-z0-9-]+\/$/i, login: true, geo: true, descr: 'Фільми, серіали, аніме' },
    { id: 'eneyida', name: 'Eneyida', host: 'https://eneyida.tv', engine: 'dle', hostRe: /(^|\.)eneyida\.[a-z]+$/i, geo: true, descr: 'Фільми й серіали' },
    { id: 'uafilm', name: 'UAFilm', host: 'https://klonua.com', engine: 'dle', hostRe: /(^|\.)klonua\.[a-z]+$/i, descr: 'Фільми й серіали (klonua)' },
    { id: 'kinotron', name: 'Kinotron', host: 'https://kinotron.tv', engine: 'dle', hostRe: /(^|\.)kinotron\.[a-z]+$/i, descr: 'Фільми й серіали' },
    { id: 'anitube', name: 'AniTube', host: 'https://anitube.in.ua', engine: 'dle', hostRe: /(^|\.)anitube\.[a-z.]+$/i, anime: true, descr: 'Аніме: озвучки, плеєри Ashdi/Moon' },
    { id: 'animeua', name: 'AnimeUA', host: 'https://animeua.club', engine: 'dle', hostRe: /(^|\.)animeua\.[a-z]+$/i, anime: true, descr: 'Аніме' }
  ];
  var BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';
  var TYPE_LABEL = { film: 'фільм', serial: 'серіал' };
  var LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  var LEN_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  var DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  var DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  var CLEN_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
  var FIXED = null;
  var inflateMode = 'auto';

  function debug() {
    try {
      if (root && root.UA_DEBUG && typeof console !== 'undefined' && console.log) {
        var args = ['[ua_sources]'];
        var i;
        for (i = 0; i < arguments.length; i++) args.push(arguments[i]);
        console.log.apply(console, args);
      }
    } catch (e) {}
  }

  function error(message, status) {
    var err = new Error(message);
    err.status = status || 0;
    return err;
  }

  function isNode() {
    try {
      return typeof module === 'object' && !!module.exports && typeof process !== 'undefined' && !!(process.versions && process.versions.node);
    } catch (e) {
      return false;
    }
  }

  function nodeRequire(name) {
    if (!isNode() || typeof require !== 'function') return null;
    try {
      return require(name);
    } catch (e) {
      return null;
    }
  }

  function originOf(url) {
    var m = String(url || '').match(/^(https?:\/\/[^\/]+)/i);
    return m ? m[1] : '';
  }

  function hostOf(url) {
    var m = String(url || '').match(/^https?:\/\/([^\/:]+)/i);
    return m ? m[1].toLowerCase() : '';
  }

  function trimSlash(s) {
    return String(s || '').replace(/\/+$/, '');
  }

  function norm(s) {
    return String(s || '').toLowerCase().replace(/['’`]/g, '').replace(/[^0-9a-zа-яіїєґё]+/gi, ' ').replace(/\s+/g, ' ').trim();
  }

  function plainText(s) {
    return String(s || '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/https?:\/\/\S+/g, '').replace(/[#>*_`]/g, '').replace(/\s+/g, ' ').trim();
  }

  function padB64(s) {
    s = String(s || '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    return s;
  }

  function b64decode(s) {
    s = padB64(s);
    if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(s, 'base64'));
    var bin = atob(s);
    var out = new Uint8Array(bin.length);
    var i;
    for (i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) & 255;
    return out;
  }

  function bytesToString(bytes) {
    if (typeof TextDecoder === 'function') {
      try {
        return new TextDecoder('utf-8').decode(bytes);
      } catch (e) {}
    }
    var s = '';
    var i;
    for (i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    try {
      return decodeURIComponent(escape(s));
    } catch (e2) {
      return s;
    }
  }

  function concatBytes(a, b) {
    var out = new Uint8Array(a.length + b.length);
    out.set(a, 0);
    out.set(b, a.length);
    return out;
  }

  function createCache(max, ttl) {
    var map = {};
    var order = [];
    return {
      get: function (key) {
        var hit = map[key];
        if (!hit) return undefined;
        if (ttl && Date.now() - hit.t > ttl) {
          delete map[key];
          return undefined;
        }
        return hit.v;
      },
      set: function (key, value) {
        if (!map.hasOwnProperty(key)) order.push(key);
        map[key] = { t: Date.now(), v: value };
        while (order.length > max) {
          var old = order.shift();
          delete map[old];
        }
      },
      del: function (key) {
        delete map[key];
      }
    };
  }

  /* Найпростіший cookie-jar: домен → {ім'я: значення}. Тримає PHPSESSID і
     dle_user_id/dle_password між запитами (пошук DLE, playlists.php, вхід). */
  function createCookieJar(initial) {
    var store = {};
    function domainOf(url) {
      return hostOf(url).replace(/^www\./, '');
    }
    function put(domain, pair) {
      var eq = pair.indexOf('=');
      if (eq <= 0) return;
      var name = pair.slice(0, eq).trim();
      var value = pair.slice(eq + 1).trim();
      if (!store[domain]) store[domain] = {};
      if (value === '' || value === 'deleted') delete store[domain][name];
      else store[domain][name] = value;
    }
    var jar = {
      store: function (url, list) {
        var d = domainOf(url);
        var i;
        for (i = 0; i < (list || []).length; i++) put(d, String(list[i]).split(';')[0]);
      },
      set: function (url, cookieString) {
        var d = domainOf(url);
        var parts = String(cookieString || '').split(';');
        var i;
        for (i = 0; i < parts.length; i++) put(d, parts[i]);
      },
      header: function (url) {
        var h = domainOf(url);
        var out = [];
        var d;
        for (d in store) {
          if (!store.hasOwnProperty(d)) continue;
          if (h !== d && h.slice(-(d.length + 1)) !== '.' + d) continue;
          var n;
          for (n in store[d]) if (store[d].hasOwnProperty(n)) out.push(n + '=' + store[d][n]);
        }
        return out.join('; ');
      }
    };
    if (initial) {
      var u;
      for (u in initial) if (initial.hasOwnProperty(u)) jar.set(u, initial[u]);
    }
    return jar;
  }

  function posterUrl(host, image) {
    if (!image) return '';
    if (typeof image === 'string') {
      if (image.indexOf('http') === 0) return image;
      return trimSlash(host) + '/api/uploads/images/' + image.replace(/^\//, '');
    }
    var file = image.preview || image.original || '';
    if (!file) return '';
    if (String(file).indexOf('http') === 0) return file;
    return trimSlash(host) + '/api/uploads/images/' + String(file).replace(/^\//, '');
  }

  function fetchText(url, options) {
    options = options || {};
    var origin = options.origin || originOf(url) || ANIMEON;
    var headers = {
      'User-Agent': UA,
      'Referer': options.referer || (origin + '/'),
      'Origin': origin,
      'Accept': options.accept || 'application/json, text/plain, */*',
      'Accept-Language': 'uk-UA,uk;q=0.9,en;q=0.8'
    };
    if (options.headers) {
      var hk;
      for (hk in options.headers) {
        if (options.headers.hasOwnProperty(hk)) headers[hk] = options.headers[hk];
      }
    }
    /* Cookie: у Node і в нативному запиті Android заголовок Cookie працює;
       у браузері він заборонений, там працює credentials: 'include'. */
    var cookie = [options.cookie || '', options.jar ? options.jar.header(url) : ''].filter(Boolean).join('; ');
    if (cookie) headers.Cookie = cookie;
    var timeout = options.timeout || TIMEOUT;
    return new Promise(function (resolve, reject) {
      var done = false;
      function finish(err, value) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (err) reject(err);
        else resolve(value);
      }
      var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      var timer = setTimeout(function () {
        if (ctrl) {
          try { ctrl.abort(); } catch (e) {}
        }
        finish(error('Час очікування вичерпано', 408));
      }, timeout);
      if (typeof fetch !== 'function') {
        finish(error('Немає з\'єднання: fetch недоступний', 0));
        return;
      }
      var init = {
        method: options.method || 'GET',
        headers: headers
      };
      if (options.body) init.body = options.body;
      if (options.withCredentials) init.credentials = 'include';
      if (ctrl) init.signal = ctrl.signal;
      fetch(url, init).then(function (res) {
        if (options.jar) {
          try {
            var list = res.headers.getSetCookie ? res.headers.getSetCookie() : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
            options.jar.store(res.url || url, list);
          } catch (eJar) {}
        }
        return res.text().then(function (text) {
          if (!res.ok) {
            var err = error('Сервер відповів помилкою (HTTP ' + res.status + ')', res.status);
            err.body = text;
            finish(err);
            return;
          }
          finish(null, text);
        }, function () {
          finish(error('Не вдалося прочитати відповідь', 502));
        });
      }, function (e) {
        if (e && e.name === 'AbortError') return;
        finish(error('Немає з\'єднання', 0));
      });
    });
  }

  function parseJson(text) {
    try {
      return JSON.parse(text);
    } catch (e) {
      throw error('Неочікувана відповідь сервера', 502);
    }
  }

  function createClient(opts) {
    opts = opts || {};
    var host = trimSlash(opts.host || ANIMEON);
    var fetchImpl = opts.fetchText || fetchText;
    var cache = createCache(CACHE_MAX, CACHE_TTL);
    var redirects = 0;

    function getJson(path) {
      var key = 'GET ' + host + path;
      var hit = cache.get(key);
      if (hit) return hit;
      var promise = fetchImpl(host + path, {
        referer: host + '/',
        origin: host,
        accept: 'application/json',
        timeout: opts.timeout || TIMEOUT
      }).then(function (text) {
        var data = parseJson(text);
        if (data && data.moved && data.redirectTo) {
          if (redirects > 2) throw error('Забагато переадресацій', 502);
          redirects++;
          var next = '/api/anime/' + encodeURIComponent(data.redirectTo);
          cache.del(key);
          return getJson(next);
        }
        return data;
      });
      cache.set(key, promise);
      promise.then(function () {}, function () {
        if (cache.get(key) === promise) cache.del(key);
      });
      return promise;
    }

    function mapItem(item) {
      return {
        id: item.id,
        title: item.titleUa || item.titleEn || item.titleOriginal || '',
        titleUa: item.titleUa || '',
        titleEn: item.titleEn || '',
        original: item.titleOriginal || item.titleEn || '',
        synonyms: item.synonyms || [],
        slug: item.slug || '',
        year: String(item.releaseDate || '').slice(0, 4),
        type: item.type || '',
        status: item.status || '',
        episodes: item.episodesAired || item.episodes || 0,
        poster: posterUrl(host, item.image) || (String(item.backgroundImage || '').indexOf('http') === 0 ? item.backgroundImage : ''),
        description: plainText(item.description).slice(0, 500)
      };
    }

    function search(text) {
      var q = String(text || '').trim();
      if (q.length < 2) return Promise.resolve([]);
      return getJson('/api/anime/search?text=' + encodeURIComponent(q)).then(function (data) {
        var list = data && data.result ? data.result : (data && data.length ? data : []);
        var out = [];
        var i;
        for (i = 0; i < list.length; i++) out.push(mapItem(list[i]));
        return out;
      });
    }

    function translations(animeId) {
      return getJson('/api/player/' + encodeURIComponent(animeId) + '/translations').then(function (data) {
        var list = data && data.translations ? data.translations : [];
        var out = [];
        var i;
        for (i = 0; i < list.length; i++) {
          var row = list[i] || {};
          var tr = row.translation || {};
          var players = [];
          var j;
          var rawPlayers = row.player || [];
          for (j = 0; j < rawPlayers.length; j++) {
            var p = rawPlayers[j] || {};
            if (!p.id) continue;
            players.push({
              id: p.id,
              name: p.name || 'Плеєр',
              episodesCount: p.episodesCount || 0,
              hasAds: !!p.hasAds
            });
          }
          if (!tr.id || !players.length) continue;
          out.push({
            id: tr.id,
            name: tr.name || 'Озвучка',
            isSub: !!tr.isSub,
            players: players
          });
        }
        return out;
      });
    }

    function episodes(animeId, playerId, translationId, skip, take) {
      var path = '/api/player/' + encodeURIComponent(animeId) + '/episodes?take=' + (take || 100) + '&skip=' + (skip || 0) + '&playerId=' + encodeURIComponent(playerId) + '&translationId=' + encodeURIComponent(translationId) + '&includeAlternative=true';
      return getJson(path).then(function (data) {
        var list = data && data.episodes ? data.episodes : [];
        var out = [];
        var i;
        for (i = 0; i < list.length; i++) {
          var ep = list[i] || {};
          out.push({
            id: ep.id,
            episode: ep.episode,
            poster: ep.poster || ''
          });
        }
        var pag = data && data.pagination ? data.pagination : {};
        return {
          episodes: out,
          total: pag.total || out.length,
          first: pag.firstEpisode || (out[0] && out[0].episode) || 1,
          last: pag.lastEpisode || (out.length ? out[out.length - 1].episode : 0)
        };
      });
    }

    function episodeLink(episodeId) {
      return getJson('/api/player/' + encodeURIComponent(episodeId) + '/episode').then(function (data) {
        if (!data || !data.videoUrl) throw error('Посилання на відео не знайдено', 404);
        return {
          videoUrl: data.videoUrl,
          selection: data.selection || null
        };
      });
    }

    function details(slug) {
      return getJson('/api/anime/' + encodeURIComponent(slug)).then(mapItem);
    }

    return {
      host: host,
      search: search,
      translations: translations,
      episodes: episodes,
      episodeLink: episodeLink,
      details: details
    };
  }

  function scoreTitle(item, queries) {
    var names = [item.title, item.titleUa, item.titleEn, item.original].concat(item.synonyms || []);
    var best = 0;
    var qi;
    var ni;
    for (qi = 0; qi < queries.length; qi++) {
      var nq = norm(queries[qi]);
      if (nq.length < 2) continue;
      for (ni = 0; ni < names.length; ni++) {
        var nn = norm(names[ni]);
        if (!nn) continue;
        if (nn === nq) best = Math.max(best, 100);
        else if (nn.indexOf(nq) === 0 || nq.indexOf(nn) === 0) best = Math.max(best, 80);
        else if (nn.indexOf(nq) >= 0) best = Math.max(best, 60);
        else {
          var tokens = nq.split(' ');
          var hit = 0;
          var need = 0;
          var t;
          for (t = 0; t < tokens.length; t++) {
            if (tokens[t].length < 2) continue;
            need++;
            if (nn.indexOf(tokens[t]) >= 0) hit++;
          }
          if (need && hit) best = Math.max(best, Math.round(45 * hit / need));
        }
      }
    }
    return best;
  }

  function rankResults(items, queries, year) {
    var out = [];
    var i;
    for (i = 0; i < items.length; i++) {
      var item = items[i];
      var copy = {};
      var k;
      for (k in item) if (item.hasOwnProperty(k)) copy[k] = item[k];
      copy.score = scoreTitle(item, queries);
      if (year && String(item.year) === String(year)) copy.score += 8;
      if (item.status === 'anons') copy.score -= 20;
      out.push(copy);
    }
    out.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      var aa = a.status === 'anons' ? 1 : 0;
      var bb = b.status === 'anons' ? 1 : 0;
      if (aa !== bb) return aa - bb;
      if (year) {
        var da = a.year ? Math.abs(Number(a.year) - Number(year)) : 99;
        var db = b.year ? Math.abs(Number(b.year) - Number(year)) : 99;
        if (da !== db) return da - db;
      }
      return (b.episodes || 0) - (a.episodes || 0);
    });
    var relevant = [];
    for (i = 0; i < out.length; i++) if (out[i].score >= 40) relevant.push(out[i]);
    var list = relevant.length ? relevant : out;
    return list.slice(0, 24);
  }

  function searchAll(client, queries, year) {
    var uniq = [];
    var i;
    for (i = 0; i < queries.length; i++) {
      var q = String(queries[i] || '').trim();
      if (q.length >= 2 && uniq.indexOf(q) < 0) uniq.push(q);
    }
    if (!uniq.length) return Promise.resolve([]);
    var lastError = null;
    return Promise.all(uniq.map(function (q) {
      return client.search(q).then(function (list) {
        return list;
      }, function (err) {
        lastError = err;
        return [];
      });
    })).then(function (lists) {
      var byId = {};
      var li;
      for (li = 0; li < lists.length; li++) {
        var row;
        for (row = 0; row < lists[li].length; row++) {
          var item = lists[li][row];
          if (!byId[item.id]) byId[item.id] = item;
        }
      }
      var merged = [];
      var id;
      for (id in byId) if (byId.hasOwnProperty(id)) merged.push(byId[id]);
      if (!merged.length) {
        if (lastError) return Promise.reject(lastError);
        return [];
      }
      return rankResults(merged, uniq, year);
    });
  }

  function playerKind(url) {
    var h = String(url || '').toLowerCase();
    if (/\.m3u8(\?|$)/.test(h) || /\.mp4(\?|$)/.test(h)) return 'direct';
    if (h.indexOf('ashdi') >= 0) return 'ashdi';
    if (h.indexOf('fenix') >= 0) return 'fenix';
    if (h.indexOf('moon') >= 0) return 'moon';
    return 'iframe';
  }

  /* Через проксі Ashdi не відповідає (блокує адреси Cloudflare), тож тоді він останній. */
  var PROXY_RANK = { Moon: 1, Fenix: 2, Ashdi: 3 };
  var proxyMode = false;
  function playerRank(name) {
    return (proxyMode ? PROXY_RANK : PLAYER_RANK)[name] || 9;
  }

  function BitReader(bytes, bitStart) {
    this.b = bytes;
    this.p = bitStart || 0;
  }
  BitReader.prototype.bit = function () {
    var bi = this.p >> 3;
    if (bi >= this.b.length) throw error('Не вдалося розпакувати сторінку Moon', 502);
    var v = (this.b[bi] >> (this.p & 7)) & 1;
    this.p++;
    return v;
  };
  BitReader.prototype.bits = function (n) {
    var v = 0;
    var i;
    for (i = 0; i < n; i++) v |= this.bit() << i;
    return v;
  };
  BitReader.prototype.align = function () {
    var extra = this.p & 7;
    if (extra) this.p += 8 - extra;
  };

  function makeHuff(lengths) {
    var max = 0;
    var i;
    for (i = 0; i < lengths.length; i++) if (lengths[i] > max) max = lengths[i];
    var count = [];
    for (i = 0; i <= max; i++) count[i] = 0;
    for (i = 0; i < lengths.length; i++) if (lengths[i]) count[lengths[i]]++;
    var offs = [];
    offs[1] = 0;
    for (i = 1; i < max; i++) offs[i + 1] = offs[i] + count[i];
    var symbol = [];
    for (i = 0; i < lengths.length; i++) {
      var len = lengths[i];
      if (!len) continue;
      symbol[offs[len]++] = i;
    }
    return {
      count: count,
      symbol: symbol,
      max: max,
      decode: function (reader) {
        var code = 0;
        var first = 0;
        var index = 0;
        var n;
        for (n = 1; n <= max; n++) {
          code |= reader.bit();
          var cnt = count[n];
          if (code - cnt < first) return symbol[index + (code - first)];
          index += cnt;
          first = (first + cnt) << 1;
          code <<= 1;
        }
        throw error('Не вдалося розпакувати сторінку Moon', 502);
      }
    };
  }

  function fixedTables() {
    if (FIXED) return FIXED;
    var lit = [];
    var dist = [];
    var i;
    for (i = 0; i < 144; i++) lit[i] = 8;
    for (i = 144; i < 256; i++) lit[i] = 9;
    for (i = 256; i < 280; i++) lit[i] = 7;
    for (i = 280; i < 288; i++) lit[i] = 8;
    for (i = 0; i < 32; i++) dist[i] = 5;
    FIXED = { lit: makeHuff(lit), dist: makeHuff(dist) };
    return FIXED;
  }

  function dynamicTables(reader) {
    var nlit = reader.bits(5) + 257;
    var ndist = reader.bits(5) + 1;
    var nlen = reader.bits(4) + 4;
    var clen = [];
    var i;
    for (i = 0; i < 19; i++) clen[i] = 0;
    for (i = 0; i < nlen; i++) clen[CLEN_ORDER[i]] = reader.bits(3);
    var clenH = makeHuff(clen);
    var lengths = [];
    var total = nlit + ndist;
    while (lengths.length < total) {
      var sym = clenH.decode(reader);
      if (sym < 16) lengths.push(sym);
      else if (sym === 16) {
        var prev = lengths.length ? lengths[lengths.length - 1] : 0;
        var rep = reader.bits(2) + 3;
        for (i = 0; i < rep; i++) lengths.push(prev);
      } else if (sym === 17) {
        var rep2 = reader.bits(3) + 3;
        for (i = 0; i < rep2; i++) lengths.push(0);
      } else {
        var rep3 = reader.bits(7) + 11;
        for (i = 0; i < rep3; i++) lengths.push(0);
      }
    }
    return {
      lit: makeHuff(lengths.slice(0, nlit)),
      dist: makeHuff(lengths.slice(nlit, nlit + ndist))
    };
  }

  function jsInflate(bytes) {
    if (!bytes || !bytes.length) throw error('Порожня сторінка Moon', 502);
    var off = 0;
    if (bytes.length >= 2 && (bytes[0] & 15) === 8) {
      var hdr = (bytes[0] << 8) + bytes[1];
      if (hdr % 31 === 0) {
        off = 2;
        if (bytes[1] & 32) off += 4;
      }
    }
    var reader = new BitReader(bytes, off * 8);
    var out = [];
    var bfinal = 0;
    while (!bfinal) {
      bfinal = reader.bits(1);
      var btype = reader.bits(2);
      if (btype === 0) {
        reader.align();
        var len = reader.bits(16);
        var nlen = reader.bits(16);
        if ((len ^ 65535) !== nlen) throw error('Не вдалося розпакувати сторінку Moon', 502);
        var s;
        for (s = 0; s < len; s++) out.push(reader.bits(8));
      } else if (btype === 1 || btype === 2) {
        var tables = btype === 1 ? fixedTables() : dynamicTables(reader);
        var sym;
        while (true) {
          sym = tables.lit.decode(reader);
          if (sym === 256) break;
          if (sym < 256) {
            out.push(sym);
          } else {
            var li = sym - 257;
            if (li < 0 || li >= LEN_BASE.length) throw error('Не вдалося розпакувати сторінку Moon', 502);
            var length = LEN_BASE[li] + (LEN_EXTRA[li] ? reader.bits(LEN_EXTRA[li]) : 0);
            var di = tables.dist.decode(reader);
            if (di < 0 || di >= DIST_BASE.length) throw error('Не вдалося розпакувати сторінку Moon', 502);
            var dist = DIST_BASE[di] + (DIST_EXTRA[di] ? reader.bits(DIST_EXTRA[di]) : 0);
            if (dist <= 0 || dist > out.length) throw error('Не вдалося розпакувати сторінку Moon', 502);
            var start = out.length - dist;
            var c;
            for (c = 0; c < length; c++) out.push(out[start + c]);
          }
          if (out.length > 8 * 1024 * 1024) throw error('Сторінка Moon занадто велика', 502);
        }
      } else {
        throw error('Не вдалося розпакувати сторінку Moon', 502);
      }
    }
    return new Uint8Array(out);
  }

  function inflateBytes(bytes, mode) {
    var use = mode || inflateMode;
    if (use !== 'js') {
      var zlib = nodeRequire('zlib');
      if (zlib && zlib.inflateSync) {
        try {
          return Promise.resolve(new Uint8Array(zlib.inflateSync(Buffer.from(bytes))));
        } catch (e) {
          try {
            return Promise.resolve(new Uint8Array(zlib.inflateRawSync(Buffer.from(bytes))));
          } catch (e2) {}
        }
      }
      if (use !== 'node' && typeof DecompressionStream === 'function' && typeof Blob !== 'undefined' && typeof Response !== 'undefined') {
        return new Promise(function (resolve, reject) {
          try {
            var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
            new Response(stream).arrayBuffer().then(function (buf) {
              resolve(new Uint8Array(buf));
            }, function () {
              try {
                resolve(jsInflate(bytes));
              } catch (e3) {
                reject(e3);
              }
            });
          } catch (e4) {
            try {
              resolve(jsInflate(bytes));
            } catch (e5) {
              reject(e5);
            }
          }
        });
      }
    }
    try {
      return Promise.resolve(jsInflate(bytes));
    } catch (e6) {
      return Promise.reject(e6);
    }
  }

  function subtleCrypto() {
    try {
      if (typeof crypto !== 'undefined' && crypto.subtle) return crypto.subtle;
    } catch (e) {}
    var nc = nodeRequire('crypto');
    if (nc && nc.webcrypto && nc.webcrypto.subtle) return nc.webcrypto.subtle;
    return null;
  }

  function aesGcm(key, iv, data) {
    var subtle = subtleCrypto();
    if (subtle) {
      return subtle.importKey('raw', key, { name: 'AES-GCM' }, false, ['decrypt']).then(function (k) {
        return subtle.decrypt({ name: 'AES-GCM', iv: iv }, k, data);
      }).then(function (buf) {
        return new Uint8Array(buf);
      });
    }
    var nc = nodeRequire('crypto');
    if (nc && nc.createDecipheriv) {
      return new Promise(function (resolve, reject) {
        try {
          var decipher = nc.createDecipheriv('aes-256-gcm', Buffer.from(key), Buffer.from(iv));
          var tag = data.subarray(data.length - 16);
          var enc = data.subarray(0, data.length - 16);
          decipher.setAuthTag(Buffer.from(tag));
          var out = Buffer.concat([decipher.update(Buffer.from(enc)), decipher.final()]);
          resolve(new Uint8Array(out));
        } catch (e) {
          reject(error('Не вдалося розшифрувати плеєр Moon', 502));
        }
      });
    }
    return Promise.reject(error('AES-GCM недоступний у цьому плеєрі', 501));
  }

  function moonParams(script) {
    var slice = String(script || '').match(/\.slice\(\s*(\d+)\s*,\s*(\d+)\s*\)/);
    var key = String(script || '').match(/atob\(\s*['"]([^'"]+)['"]\s*\)/);
    if (!slice || !key) return null;
    var start = parseInt(slice[1], 10);
    var end = parseInt(slice[2], 10);
    if (!(end - start === 32)) return null;
    return { start: start, end: end, key: key[1] };
  }

  function decryptMoon(html, mode) {
    var payloadMatch = String(html).match(/<script[^>]*type=["']application\/octet-stream["'][^>]*>([\s\S]*?)<\/script>/i);
    var scriptMatch = String(html).match(/<script>([\s\S]*?)<\/script>/i);
    if (!payloadMatch) return Promise.reject(error('Сторінка Moon без зашифрованого блока', 502));
    var params = moonParams(scriptMatch && scriptMatch[1]) || MOON_FALLBACK;
    var buf = b64decode(payloadMatch[1]);
    if (buf.length < params.end + 16) {
      params = MOON_FALLBACK;
    }
    if (buf.length < params.end + 16) return Promise.reject(error('Блок Moon коротший, ніж очікувалось', 502));
    var keyPart = buf.subarray(params.start, params.end);
    var constKey = b64decode(params.key);
    if (constKey.length < 32 || keyPart.length < 32) return Promise.reject(error('Ключ Moon не зійшовся', 502));
    var key = new Uint8Array(32);
    var i;
    for (i = 0; i < 32; i++) key[i] = constKey[i] ^ keyPart[i];
    var rest = concatBytes(buf.subarray(0, params.start), buf.subarray(params.end));
    var iv = rest.subarray(0, 12);
    var data = rest.subarray(12);
    return aesGcm(key, iv, data).then(function (plain) {
      return inflateBytes(plain, mode);
    }).then(function (page) {
      return bytesToString(page);
    });
  }

  function rollingXor(bytes) {
    if (!bytes || bytes.length < 34) return '';
    var seed = bytes[0];
    var key = bytes.subarray(1, 33);
    var out = new Uint8Array(bytes.length - 33);
    var roll = seed;
    var i;
    for (i = 0; i < out.length; i++) {
      var k = key[i % 32];
      out[i] = bytes[i + 33] ^ k ^ roll;
      roll = (bytes[i + 33] + k) & 255;
    }
    return bytesToString(out);
  }

  function xorString(b64, key) {
    var bytes = b64decode(b64);
    var out = '';
    var i;
    for (i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i] ^ key.charCodeAt(i % key.length));
    try {
      return decodeURIComponent(escape(out));
    } catch (e) {
      return out;
    }
  }

  function longestAtob(text) {
    var re = /atob\(\s*["']([A-Za-z0-9+/=]{80,})["']\s*\)/g;
    var best = '';
    var m;
    while ((m = re.exec(text))) {
      if (m[1].length > best.length) best = m[1];
    }
    return best;
  }

  function firstM3u8(text) {
    var m = String(text || '').match(/https?:\/\/[^'"\s<>]+?\.m3u8[^'"\s<>]*/i);
    return m ? m[0] : '';
  }

  function extractMoonStream(pageHtml) {
    var direct = firstM3u8(pageHtml);
    if (direct) return { url: direct, poster: '' };
    var blob = longestAtob(pageHtml);
    var inner = blob ? rollingXor(b64decode(blob)) : pageHtml;
    var keyMatch = inner.match(/var\s+k\s*=\s*["']([^"']+)["']/);
    var videoMatch = inner.match(/rawVideo\s*=\s*[A-Za-z0-9_]+\(\s*["']([^"']+)["']\s*\)/);
    var posterMatch = inner.match(/rawPoster\s*=\s*[A-Za-z0-9_]+\(\s*["']([^"']+)["']\s*\)/);
    var url = '';
    if (keyMatch && videoMatch) url = xorString(videoMatch[1], keyMatch[1]);
    if (!url || url.indexOf('http') !== 0) url = firstM3u8(inner);
    var poster = '';
    if (keyMatch && posterMatch) poster = xorString(posterMatch[1], keyMatch[1]);
    if (!url) {
      return {
        url: '',
        poster: poster,
        reason: 'прямий потік Moon не знайдено (лише сторінка плеєра)'
      };
    }
    return { url: url, poster: poster.indexOf('http') === 0 ? poster : '' };
  }

  function decodeMoonPage(html, options) {
    options = options || {};
    var mode = options.inflateMode || inflateMode;
    if (String(html).indexOf('application/octet-stream') < 0) {
      return Promise.resolve(extractMoonStream(html));
    }
    return decryptMoon(html, mode).then(function (page) {
      var found = extractMoonStream(page);
      found.page = page;
      return found;
    });
  }

  /* ---------- PlayerJS: Ashdi, Tortuga, HDVB, Monstro, плеєр UAKino ---------- */

  var ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ', laquo: '«', raquo: '»', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', bull: '•' };

  function decodeEntities(s) {
    return String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, function (m, e) {
      if (e.charAt(0) === '#') {
        var code = e.charAt(1) === 'x' || e.charAt(1) === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        if (!(code > 0) || code > 0xFFFF) return m;
        return String.fromCharCode(code);
      }
      var v = ENTITIES[e.toLowerCase()];
      return v === undefined ? m : v;
    });
  }

  function stripTags(s) {
    return decodeEntities(String(s || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
  }

  function attr(tag, name) {
    var m = String(tag || '').match(new RegExp('\\s' + name + '\\s*=\\s*("([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i'));
    if (!m) return null;
    return decodeEntities(m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4]);
  }

  function absUrl(href, base) {
    if (!href) return '';
    var url = decodeEntities(String(href).trim()).replace(/\\\//g, '/');
    if (!url || /^(javascript|data|mailto|#)/i.test(url)) return '';
    if (url.indexOf('//') === 0) return 'https:' + url;
    if (/^https?:\/\//i.test(url)) return url;
    var origin = originOf(base);
    if (!origin) return '';
    if (url.charAt(0) === '/') return origin + url;
    var dir = String(base).split(/[?#]/)[0].replace(/[^\/]*$/, '');
    return dir + url;
  }

  function pathOf(url) {
    var m = String(url || '').match(/^https?:\/\/[^\/]+(\/[^?#]*)?/i);
    return m ? (m[1] || '/') : '';
  }

  function binaryString(b64) {
    var bytes = b64decode(b64);
    var s = '';
    var i;
    for (i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return s;
  }

  /* PlayerJS «#2…»: base64, у який вставлено сміттєві шматки «//base64(xx_hex)». */
  function decodePlayerjs(file) {
    if (!/^#2/.test(String(file || ''))) return null;
    var s = String(file).slice(2).replace(/\\\//g, '/');
    function isTrash(chunk) {
      try {
        return /^[a-z]{2,12}_[0-9a-f]{16,64}$/i.test(binaryString(chunk));
      } catch (e) {
        return false;
      }
    }
    function removeOne() {
      var runs = [];
      var re = /\/\/([A-Za-z0-9+]+={0,2})/g;
      var m;
      while ((m = re.exec(s))) {
        runs.push({ at: m.index, run: m[1] });
        re.lastIndex = m.index + 1;
      }
      var i;
      for (i = 0; i < runs.length; i++) {
        if (/=$/.test(runs[i].run) && isTrash(runs[i].run)) {
          s = s.slice(0, runs[i].at) + s.slice(runs[i].at + 2 + runs[i].run.length);
          return true;
        }
      }
      for (i = 0; i < runs.length; i++) {
        var r = runs[i];
        var len;
        for (len = r.run.length - r.run.length % 4; len >= 8; len -= 4) {
          if (isTrash(r.run.slice(0, len))) {
            s = s.slice(0, r.at) + s.slice(r.at + 2 + len);
            return true;
          }
        }
      }
      return false;
    }
    var guard;
    for (guard = 0; guard < 200 && removeOne(); guard++) {}
    var out = '';
    try {
      out = bytesToString(b64decode(s));
    } catch (e) {
      return null;
    }
    return /^\s*(\[|https?:|\{|\/\/)/.test(out) ? out : null;
  }

  function jsString(html, key) {
    var re = new RegExp('[\\s,{]["\']?' + key + '["\']?\\s*:\\s*([\'"])((?:\\\\.|(?!\\1)[\\s\\S])*)\\1');
    var m = String(html || '').match(re);
    if (!m) return null;
    return m[2].replace(/\\(.)/g, function (s, c) {
      return c === 'n' ? '\n' : c;
    });
  }

  function seasonOf(s) {
    s = String(s || '');
    if (/\d+\s*[-–]\s*\d+[\s_-]*(сезон|sezon)/i.test(s)) return null;
    var m = s.match(/(?:сезон|season|sezon)[\s_-]*(\d+)|(\d+)(?:st|nd|rd|th|-?й)?[\s_-]*(?:сезон|sezon|season)/i);
    return m ? Number(m[1] || m[2]) : null;
  }

  function episodeOf(s) {
    var m = String(s || '').match(/(\d+)\s*(?:сері|серия|епізод|эпизод|episode|ep\b)|(?:сері[яї]|серия|епізод|episode|ep)\s*(\d+)|^\s*(\d+)\b/i);
    return m ? Number(m[1] || m[2] || m[3]) : null;
  }

  function flattenFolders(nodes, path, out) {
    var i;
    for (i = 0; i < (nodes || []).length; i++) {
      var n = nodes[i] || {};
      if (n.folder && n.folder.length !== undefined) flattenFolders(n.folder, path.concat(String(n.title || '').trim()), out);
      else if (n.file) out.push({ path: path, title: String(n.title || '').trim(), file: n.file, subtitle: n.subtitle || '', poster: n.poster || '' });
    }
    return out;
  }

  function parsePlayerjs(html) {
    var file = jsString(html, 'file');
    if (!file) return null;
    var subtitle = jsString(html, 'subtitle') || '';
    var poster = jsString(html, 'poster') || '';
    var trimmed = file.trim();
    if (trimmed.charAt(0) === '#') {
      var decoded = decodePlayerjs(trimmed);
      if (!decoded) return null;
      trimmed = decoded.trim();
    }
    if (/^\[\s*\{/.test(trimmed)) {
      var data;
      try {
        data = JSON.parse(trimmed);
      } catch (e) {
        return null;
      }
      return { folders: flattenFolders(data, [], []), poster: poster };
    }
    return { file: trimmed, subtitle: subtitle, poster: poster };
  }

  /* «[1080p]url1 or url2,[720p]url3» → {url, quality:{…}} */
  function parseQualities(str) {
    var out = {};
    var order = [];
    var parts = String(str || '').split(/,(?=\s*(?:\[|https?:|\/\/))/);
    var i;
    for (i = 0; i < parts.length; i++) {
      var part = parts[i].trim();
      if (!part) continue;
      var m = part.match(/^\[([^\]]*)\](.+)$/);
      var label = m ? m[1] : 'auto';
      var url = (m ? m[2] : part).split(' or ')[0].trim();
      if (url.indexOf('//') === 0) url = 'https:' + url;
      if (!/^https?:/i.test(url)) continue;
      if (!out[label]) {
        out[label] = url;
        order.push(label);
      }
    }
    return { map: out, order: order };
  }

  function parseSubtitles(str) {
    var out = [];
    if (!str) return out;
    var parts = String(str).split(/,(?=\s*\[)/);
    var i;
    for (i = 0; i < parts.length; i++) {
      var m = parts[i].trim().match(/^\[([^\]]*)\](.+)$/);
      var url = (m ? m[2] : parts[i]).trim();
      if (url.indexOf('//') === 0) url = 'https:' + url;
      if (/^https?:/i.test(url)) out.push({ label: m ? m[1] : 'Субтитри', url: url });
    }
    return out;
  }

  function toStream(file, subtitle) {
    var q = parseQualities(file);
    if (!q.order.length) return null;
    var best = q.order.slice().sort(function (a, b) {
      return (parseInt(b, 10) || 0) - (parseInt(a, 10) || 0);
    })[0];
    var quality = null;
    if (q.order.length > 1) {
      quality = {};
      var i;
      for (i = 0; i < q.order.length; i++) quality[q.order[i]] = q.map[q.order[i]];
    }
    return { url: q.map[best], quality: quality, subtitles: parseSubtitles(subtitle) };
  }

  function playerName(url) {
    var h = hostOf(url);
    if (/ashdi/.test(h)) return 'Ashdi';
    if (/moon/.test(h)) return 'Moon';
    if (/fenix/.test(h)) return 'Fenix';
    if (/tortuga/.test(h)) return 'Tortuga';
    if (/hdvb/.test(h)) return 'HDVB';
    if (/zetvideo/.test(h)) return 'Zetvideo';
    if (/monstro/.test(h)) return 'Monstro';
    if (/uakino/.test(h)) return 'UAKino';
    return h.replace(/^www\./, '') || 'Плеєр';
  }

  /* Вибір серії з папок PlayerJS за сезоном/серією/озвучкою. */
  function pickFolder(folders, selection) {
    selection = selection || {};
    var best = null;
    var bestScore = -1;
    var i;
    for (i = 0; i < folders.length; i++) {
      var f = folders[i];
      var score = 0;
      if (selection.episode && episodeOf(f.title) === Number(selection.episode)) score += 4;
      if (selection.season && seasonOf(f.path.join(' ')) === Number(selection.season)) score += 2;
      if (selection.voice && norm(f.path.join(' ')).indexOf(norm(selection.voice)) >= 0) score += 1;
      if (score > bestScore) {
        bestScore = score;
        best = f;
      }
    }
    return best;
  }

  function playerStreamFromHtml(html, url, selection) {
    var p = parsePlayerjs(html);
    var name = playerName(url);
    if (p && p.folders && p.folders.length) {
      var f = pickFolder(p.folders, selection);
      var s = f ? toStream(f.file, f.subtitle) : null;
      if (s) {
        s.player = name;
        s.poster = f.poster || '';
        return s;
      }
    }
    if (p && p.file) {
      var st = toStream(p.file, p.subtitle);
      if (st) {
        st.player = name;
        st.poster = p.poster || '';
        return st;
      }
    }
    var m = String(html).match(/["'](https?:\/\/[^"'\s<>]+?\.(?:m3u8|mp4)(?:\?[^"'\s<>]*)?)["']/i);
    if (m) return { url: m[1], player: name };
    return null;
  }

  /* Будь-який iframe-плеєр на PlayerJS. Ashdi — окремий випадок цього ж розбору. */
  function resolvePlayerjs(url, fetchImpl, options) {
    options = options || {};
    var referer = options.referer || (originOf(url) + '/');
    return fetchImpl(url, {
      referer: referer,
      origin: originOf(referer),
      accept: 'text/html,*/*',
      headers: { 'User-Agent': BROWSER_UA }
    }).then(function (html) {
      if (/Контент недоступний|Плеєр недоступний|Файл не знайдено|File not found|Video not found/i.test(String(html).slice(0, 20000)) && !jsString(html, 'file')) {
        return { url: url, player: playerName(url), external: true, reason: 'відео прибрали з плеєра ' + playerName(url) };
      }
      var s = playerStreamFromHtml(html, url, options.selection);
      if (s) {
        if (!s.referer) s.referer = originOf(url) + '/';
        return s;
      }
      return { url: url, player: playerName(url), external: true, reason: 'прямий потік ' + playerName(url) + ' не знайдено' };
    });
  }

  function resolveAshdi(url, fetchImpl, options) {
    return resolvePlayerjs(url, fetchImpl, options).then(function (s) {
      s.player = 'Ashdi';
      return s;
    });
  }

  function extractAssignedJson(html, name) {
    var mark = 'window.' + name;
    var at = String(html).indexOf(mark);
    if (at < 0) return null;
    var i = String(html).indexOf('{', at);
    if (i < 0) return null;
    var depth = 0;
    var inStr = false;
    var esc = false;
    var j;
    for (j = i; j < html.length; j++) {
      var c = html.charAt(j);
      if (inStr) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}') {
        depth--;
        if (!depth) {
          try {
            return JSON.parse(html.slice(i, j + 1));
          } catch (e) {
            return null;
          }
        }
      }
    }
    return null;
  }

  function parseFenix(url) {
    var m = String(url).match(/^(https?:\/\/[^\/]+)\/embed\/([^?#]+)/i);
    if (!m) return null;
    var q = {};
    var qs = (String(url).split('?')[1] || '').split('#')[0];
    var parts = qs ? qs.split('&') : [];
    var i;
    for (i = 0; i < parts.length; i++) {
      var kv = parts[i].split('=');
      if (!kv[0]) continue;
      try {
        q[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || '');
      } catch (e) {
        q[kv[0]] = kv[1] || '';
      }
    }
    var slug = '';
    try {
      var payload = JSON.parse(bytesToString(b64decode(m[2].split('.')[0])));
      slug = payload.s || payload.slug || '';
    } catch (e2) {}
    return {
      origin: m[1],
      code: m[2],
      ep: q.ep || '1',
      edition: q.edition || 'tv',
      slug: slug
    };
  }

  function withMediaToken(url, access) {
    if (!url) return '';
    if (!access || !access.token) return url;
    if (url.indexOf('token=') >= 0) return url;
    var origin = access.origin || '';
    if (url.charAt(0) === '/' && origin) url = trimSlash(origin) + url;
    if (origin && url.indexOf(origin) !== 0) return url;
    return url + (url.indexOf('?') >= 0 ? '&' : '?') + 'token=' + encodeURIComponent(access.token);
  }

  function pickFenixTrack(episode, want) {
    var tracks = episode && episode.tracks ? episode.tracks : [];
    var wantN = norm(want);
    var i;
    if (wantN) {
      for (i = 0; i < tracks.length; i++) {
        if (norm(tracks[i].label) === wantN) return tracks[i];
      }
      for (i = 0; i < tracks.length; i++) {
        var label = norm(tracks[i].label);
        if (label && (label.indexOf(wantN) >= 0 || wantN.indexOf(label) >= 0)) return tracks[i];
      }
    }
    for (i = 0; i < tracks.length; i++) if (tracks[i].is_default) return tracks[i];
    return tracks[0] || null;
  }

  function resolveFenix(url, fetchImpl, selection) {
    var parts = parseFenix(url);
    if (!parts) return Promise.resolve({ url: url, player: 'Fenix', external: true, reason: 'невідомий формат Fenix' });
    var ep = (selection && selection.episode) || parts.ep || '1';
    var edition = (selection && selection.edition) || parts.edition || 'tv';
    var trackName = (selection && (selection.track || selection.translation)) || '';
    return fetchImpl(url, {
      referer: ANIMEON + '/',
      origin: ANIMEON,
      accept: 'text/html'
    }).then(function (html) {
      var access = extractAssignedJson(html, 'FENIX_MEDIA_ACCESS');
      var token = '';
      var tm = html.match(/"playback"\s*:\s*\{[^}]*"token"\s*:\s*"([^"]+)"/);
      if (tm) token = tm[1];
      var slug = parts.slug;
      var sm = html.match(/"slug"\s*:\s*"([^"]+)"/);
      if (sm) slug = sm[1];
      function open() {
        if (token && slug) return Promise.resolve({ token: token, slug: slug });
        return fetchImpl(parts.origin + '/api/playback/open', {
          method: 'POST',
          body: JSON.stringify({ code: parts.code }),
          referer: parts.origin + '/',
          origin: parts.origin,
          accept: 'application/json',
          headers: { 'Content-Type': 'application/json' }
        }).then(function (text) {
          var data = parseJson(text);
          return {
            token: data.playback && data.playback.token,
            slug: data.slug || slug
          };
        });
      }
      return open().then(function (info) {
        if (!info.token || !info.slug) throw error('Fenix не видав доступ до потоку', 502);
        var api = parts.origin + '/api/playback/' + encodeURIComponent(info.slug) + '/episodes/' + encodeURIComponent(edition) + '/' + encodeURIComponent(ep);
        return fetchImpl(api, {
          referer: parts.origin + '/',
          origin: parts.origin,
          accept: 'application/json',
          headers: { 'X-Fenix-Playback': info.token }
        });
      }).then(function (text) {
        var data = parseJson(text);
        var episode = data.episode || {};
        var track = pickFenixTrack(episode, trackName);
        var raw = '';
        var codec = '';
        if (track && track.cast_avc_url) {
          raw = track.cast_avc_url;
          codec = 'avc';
        } else if (episode.cast_avc_url) {
          raw = episode.cast_avc_url;
          codec = 'avc';
        } else if (track && track.hls_url) {
          raw = track.hls_url;
          codec = track.video_codec || '';
        } else {
          raw = episode.hls_master_url || '';
          codec = episode.video_codec || '';
        }
        var play = withMediaToken(raw, access);
        if (!play) throw error('Fenix не повернув посилання на відео', 502);
        if (play.indexOf('token=') < 0 && /fenixplay\.xyz/i.test(play)) throw error('Fenix не видав токен медіа', 502);
        var subs = [];
        var list = episode.subtitles || [];
        var i;
        for (i = 0; i < list.length; i++) {
          var u = withMediaToken(list[i].url, access);
          if (u) subs.push({ label: list[i].label || list[i].language || 'Субтитри', url: u });
        }
        return {
          url: play,
          player: 'Fenix',
          subtitles: subs,
          referer: parts.origin + '/',
          codec: codec
        };
      });
    });
  }

  function resolveMoon(url, fetchImpl, options) {
    var clean = String(url).split('?')[0];
    if (clean.charAt(clean.length - 1) !== '/') clean += '/';
    var referer = (options && options.referer) || (ANIMEON + '/');
    return fetchImpl(clean, {
      referer: referer,
      origin: originOf(referer) || ANIMEON,
      accept: 'text/html'
    }).then(function (html) {
      if (html && html.charAt(0) === '{') {
        var data = parseJson(html);
        var direct = data.videoUrl || data.url || data.hls || '';
        if (direct && playerKind(direct) === 'direct') return { url: direct, player: 'Moon', referer: originOf(clean) + '/' };
      }
      return decodeMoonPage(html, options).then(function (decoded) {
        if (decoded.url) {
          return { url: decoded.url, player: 'Moon', poster: decoded.poster || '', referer: originOf(clean) + '/' };
        }
        return {
          url: url,
          player: 'Moon',
          external: true,
          reason: decoded.reason || 'прямий потік Moon не знайдено'
        };
      });
    });
  }

  function resolveVideo(url, options) {
    options = options || {};
    var fetchImpl = options.fetchText || fetchText;
    var kind = playerKind(url);
    if (!url) return Promise.reject(error('Порожнє посилання на відео', 404));
    if (kind === 'direct') return Promise.resolve({ url: url, player: 'direct' });
    if (kind === 'ashdi') return resolveAshdi(url, fetchImpl, options);
    if (kind === 'fenix') return resolveFenix(url, fetchImpl, options.selection);
    if (kind === 'moon') return resolveMoon(url, fetchImpl, options);
    /* Невідомий iframe: пробуємо як PlayerJS, інакше віддаємо сторінку плеєра. */
    return resolvePlayerjs(url, fetchImpl, options).then(function (s) {
      if (s.external) s.player = 'iframe';
      return s;
    }, function () {
      return { url: url, player: 'iframe', external: true, reason: 'невідомий плеєр' };
    });
  }

  function movieQueries(movie) {
    movie = movie || {};
    var list = [];
    function add(s) {
      s = String(s || '').trim();
      if (s.length >= 2 && list.indexOf(s) < 0) list.push(s);
    }
    add(movie.title);
    add(movie.name);
    add(movie.original_title);
    add(movie.original_name);
    var i;
    for (i = 0; i < list.length; i++) {
      var short = list[i].split(/[:–—]/)[0].trim();
      add(short);
    }
    return list;
  }

  /* Українська й англійська назви з TMDB: Lampa часто показує картку російською,
     а українські сайти російських назв не знають. */
  function tmdbTitles(movie) {
    return new Promise(function (resolve) {
      try {
        var L = root.Lampa;
        movie = movie || {};
        if (!L || !L.TMDB || !L.TMDB.api || !L.TMDB.key || !movie.id || !L.Reguest) return resolve([]);
        if (movie.source && movie.source !== 'tmdb' && movie.source !== 'cub') return resolve([]);
        var type = movieSerial(movie) ? 'tv' : 'movie';
        var url = L.TMDB.api(type + '/' + movie.id + '?api_key=' + L.TMDB.key() + '&language=uk-UA&append_to_response=translations,alternative_titles');
        var net = new L.Reguest();
        net.timeout(8000);
        net.silent(url, function (json) {
          try {
            if (typeof json === 'string') json = JSON.parse(json);
            var out = [];
            var push = function (t) {
              t = String(t || '').trim();
              if (t && out.indexOf(t) < 0) out.push(t);
            };
            push(json.title || json.name);
            var tr = json.translations && json.translations.translations || [];
            var i;
            for (i = 0; i < tr.length; i++) {
              if (tr[i].iso_639_1 === 'uk' && tr[i].data) push(tr[i].data.title || tr[i].data.name);
            }
            for (i = 0; i < tr.length; i++) {
              if (tr[i].iso_639_1 === 'en' && tr[i].data) push(tr[i].data.title || tr[i].data.name);
            }
            push(json.original_title || json.original_name);
            var alt = json.alternative_titles ? (json.alternative_titles.titles || json.alternative_titles.results || []) : [];
            for (i = 0; i < alt.length; i++) if (alt[i].iso_3166_1 === 'UA') push(alt[i].title);
            resolve(out);
          } catch (e) {
            resolve([]);
          }
        }, function () {
          resolve([]);
        });
      } catch (e) {
        resolve([]);
      }
    });
  }

  /* Спершу українські назви, далі оригінал; російські — лише якщо інших немає. */
  function mergeQueries(extra, base) {
    var list = [];
    var ru = [];
    var all = (extra || []).concat(base || []);
    var i;
    for (i = 0; i < all.length; i++) {
      var q = String(all[i] || '').trim();
      if (q.length < 2 || list.indexOf(q) >= 0 || ru.indexOf(q) >= 0) continue;
      if (isRussian(q) || (/[а-яё]/i.test(q) && !/[іїєґ]/i.test(q) && extra && extra.length && extra.indexOf(q) < 0)) ru.push(q);
      else list.push(q);
    }
    for (i = 0; i < list.length; i++) {
      var short = list[i].split(/[:–—]/)[0].trim();
      if (short.length >= 2 && list.indexOf(short) < 0) list.push(short);
    }
    return list.length ? list : ru;
  }

  function movieYear(movie) {
    movie = movie || {};
    var s = movie.release_date || movie.first_air_date || movie.year || '';
    var m = String(s).match(/(19|20)\d{2}/);
    return m ? m[0] : '';
  }

  function movieTitle(movie) {
    movie = movie || {};
    return movie.title || movie.name || movie.original_title || movie.original_name || '';
  }

  function movieSerial(movie) {
    movie = movie || {};
    if (movie.number_of_seasons || movie.first_air_date || (movie.name && !movie.title)) return true;
    if (movie.release_date || movie.title) return false;
    return undefined;
  }

  /* ================= DLE-рушій: спільний для восьми сайтів ================= */

  function sourceConfig(id) {
    var i;
    for (i = 0; i < SOURCES.length; i++) if (SOURCES[i].id === id) return SOURCES[i];
    return null;
  }

  function normalizeTitle(s) {
    return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/['ʼ’`]/g, '').replace(/[^0-9a-z\u00c0-\u024f\u0400-\u04ff]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  /* Назва без сезону, частини й року: «Ван Піс 2 сезон (2001)» → «ван піс». */
  function baseTitle(s) {
    var n = normalizeTitle(s);
    var cut = n.replace(/\s*((\d+\s*)+сезон|сезон\s*\d+|season\s*\d+|\d+(st|nd|rd|th)?\s*season|частина\s*\d+|part\s*\d+).*$/, '').trim();
    var noYear = cut.replace(/\b(19|20)\d{2}\b/g, ' ').replace(/\s+/g, ' ').trim();
    return noYear || cut || n;
  }

  function isRussian(t) {
    t = String(t || '');
    if (/[ыэъё]/i.test(t)) return true;
    return /[а-я]/i.test(t) && !/[іїєґ]/i.test(t) && /[а-я](ая|ое|ые|ой|ого|ую|ться)(?![а-я])/i.test(t);
  }

  /* Варіанти назви: match — для оцінки, search — для запитів (без CJK і російських). */
  function titleVariants(list) {
    var all = [];
    function add(t) {
      t = String(t || '').replace(/\s+/g, ' ').trim();
      if (t.length >= 2 && all.indexOf(t) < 0) all.push(t);
    }
    var i;
    for (i = 0; i < list.length; i++) {
      var t = list[i];
      add(String(t || '').replace(/\s*[(\[][^)\]]*[)\]]\s*/g, ' '));
      add(t);
    }
    for (i = 0; i < all.length; i++) {
      var short = all[i].split(/[:–—]/)[0].trim();
      if (short.length >= 3) add(short);
    }
    var cjk = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
    var search = [];
    for (i = 0; i < all.length; i++) if (!cjk.test(all[i]) && !isRussian(all[i])) search.push(all[i]);
    if (!search.length) for (i = 0; i < all.length; i++) if (!cjk.test(all[i])) search.push(all[i]);
    return { match: all, search: search.slice(0, 4) };
  }

  function altNames(item) {
    var names = String(item.title || '').split(/\s+\/\s+/);
    if (item.original) names = names.concat(String(item.original).split(/\s+\/\s+/));
    if (item.names) names = names.concat(item.names);
    var out = [];
    var i;
    for (i = 0; i < names.length; i++) if (names[i] && out.indexOf(names[i]) < 0) out.push(names[i]);
    return out;
  }

  function scoreDle(item, titles) {
    var qs = [];
    var i;
    for (i = 0; i < titles.length; i++) {
      var b0 = baseTitle(titles[i]);
      if (b0 && qs.indexOf(b0) < 0) qs.push(b0);
    }
    var names = altNames(item);
    var best = 0;
    var n;
    for (n = 0; n < names.length; n++) {
      var b = baseTitle(names[n]);
      if (!b) continue;
      var q;
      for (q = 0; q < qs.length; q++) {
        var s = 0;
        var qq = qs[q];
        if (b === qq) s = 100;
        else if ((' ' + b + ' ').indexOf(' ' + qq + ' ') >= 0) s = (b.indexOf(qq) === 0 ? 70 : 50);
        else if ((' ' + qq + ' ').indexOf(' ' + b + ' ') >= 0 && b.length > 3) s = 40;
        else {
          var words = qq.split(' ');
          var need = 0;
          var hit = 0;
          var w;
          for (w = 0; w < words.length; w++) {
            if (words[w].length <= 2) continue;
            need++;
            if ((' ' + b + ' ').indexOf(' ' + words[w] + ' ') >= 0) hit++;
          }
          if (need) s = Math.round(hit / need * 30);
        }
        if (s > best) best = s;
      }
    }
    return best;
  }

  function cleanTitle(t) {
    var v = decodeEntities(String(t || '')).replace(/^\s*(постер|poster)(\s+до)?\s+/i, '').replace(/^\s*дивитися\s+/i, '').replace(/\s+(онлайн|дивитис[ья]|дивитись|смотреть|українською)(\s.*)?$/i, '').replace(/\s+/g, ' ').trim();
    return /^(дивитис[ья]|дивитись|смотреть|watch|play|детальніше|більше|онлайн)$/i.test(v) ? '' : v;
  }

  function newsIdOf(url) {
    var m = pathOf(url).match(/\/(\d+)-[^\/]*\.html$/);
    return m ? m[1] : '';
  }

  function sameSite(url, source, host) {
    var h = hostOf(url).replace(/^www\./, '');
    if (!h) return false;
    if (h === hostOf(host).replace(/^www\./, '')) return true;
    if (source && source.hostRe && source.hostRe.test(h)) return true;
    var i;
    var mirrors = (source && source.mirrors) || [];
    for (i = 0; i < mirrors.length; i++) if (h === hostOf(mirrors[i]).replace(/^www\./, '')) return true;
    return false;
  }

  function cardIdOf(url, source) {
    var path = pathOf(url);
    if (!path) return '';
    if (/\/(page|tags|xfsearch|user|uploads|templates|engine)\//i.test(path)) return '';
    var id = newsIdOf(url);
    if (id) return 'n' + id;
    if (source && source.linkRe && source.linkRe.test(path)) return path;
    return '';
  }

  function typeOf(text, url) {
    var u = pathOf(url).toLowerCase();
    if (/\/(serials?|serialy|seriali|serial-[a-z]*|multserial[a-z]*|series|tv|anime-serial[a-z]*|cartoon-series)(\/|-)/.test(u) || /sezon|season/.test(u)) return 'serial';
    if (/\/(films?|filmy|filmi|movies?|multfilm[a-z]*|cartoons?|anime-film[a-z]*)(\/|-)/.test(u)) return 'film';
    var t = String(text || '');
    if (/\d+\s*сезон|сезон\s*\d+|\d+\s*сері[яї]|серії|аніме[\s-]*серіал|серіал/i.test(t)) return 'serial';
    if (/повнометраж|аніме[\s-]*фільм|мультфільм|\bфільм\b/i.test(t)) return 'film';
    return '';
  }

  function yearIn(text) {
    var t = String(text || '');
    var m = t.match(/xfsearch\/year\/((?:19|20)\d{2})/) || t.match(/((?:19|20)\d{2})\s*(?:р\.|рік|року)/) || t.match(/\(((?:19|20)\d{2})\)/) || t.match(/>\s*((?:19|20)\d{2})\s*(?:<|•|&bull;|,)/);
    return m ? Number(m[1]) : 0;
  }

  /* Картки з видачі пошуку DLE: посилання на новину + постер/назва/рік поруч. */
  function parseCards(html, source, host) {
    html = String(html || '');
    var marks = [];
    var re = /<a\b[^>]*>/gi;
    var m;
    while ((m = re.exec(html))) {
      var href = attr(m[0], 'href');
      if (!href) continue;
      var url = absUrl(href, host);
      if (!url || !sameSite(url, source, host)) continue;
      var id = cardIdOf(url, source);
      if (!id) continue;
      marks.push({ id: id, url: url, at: m.index, tag: m[0] });
    }
    var byId = {};
    var order = [];
    var i;
    for (i = 0; i < marks.length; i++) {
      var mk = marks[i];
      var end = Math.min(html.length, mk.at + 1800);
      var j;
      for (j = i + 1; j < marks.length; j++) {
        if (marks[j].id !== mk.id) {
          end = Math.min(end, marks[j].at);
          break;
        }
      }
      /* Початок картки буває перед посиланням (title-атрибут обгортки, постер). */
      var start = mk.at;
      var prevEnd = i > 0 && marks[i - 1].id !== mk.id ? marks[i - 1].at : -1;
      var back = html.lastIndexOf('<div', mk.at - 1);
      if (back > prevEnd && mk.at - back < 300) start = back;
      var win = html.slice(start, end);
      /* Остання картка не повинна захоплювати підвал і бокові блоки сайту. */
      var stop = win.slice(1).search(/<footer\b|<\/main>|<aside\b|<!--\s*(END|\/?dle|noindex)|<\/article>/i);
      if (stop > 0) win = win.slice(0, stop + 1);
      if (!byId[mk.id]) {
        byId[mk.id] = { id: mk.id, url: mk.url, tags: [], win: '' };
        order.push(mk.id);
      }
      byId[mk.id].tags.push(mk.tag);
      if (byId[mk.id].win.length < 6000) byId[mk.id].win += win;
    }
    var out = [];
    for (i = 0; i < order.length; i++) {
      var c = byId[order[i]];
      var card = cardFromWindow(c, source, host);
      if (card.title) out.push(card);
    }
    return out;
  }

  function cardFromWindow(c, source, host) {
    var win = c.win;
    var title = '';
    var original = '';
    var re = /<(\w+)\b([^>]*)>([\s\S]*?)<\/\1>/g;
    var m;
    var subtitleText = '';
    while ((m = re.exec(win))) {
      var cls = attr('<x' + m[2] + '>', 'class') || '';
      if (!cls) continue;
      var text = stripTags(m[3]);
      if (!text || text.length > 200) continue;
      if (/oname|original|orig-title|title-en|name-en|foriginal|subtitle/i.test(cls)) {
        if (!subtitleText) subtitleText = text;
        if (/закадров|дубляж|озвуч|субтитр|багатоголос|двоголос|одноголос|\bр\.,/i.test(text)) continue;
        var lat = text.split(/\s*(?:•|\|)\s*/);
        var k;
        for (k = 0; k < lat.length; k++) {
          if (!original && /[a-z]{3}/i.test(lat[k]) && !/[\u0400-\u04ff]/.test(lat[k]) && !/^\d+$/.test(lat[k])) original = lat[k].trim();
        }
        continue;
      }
      if (!title && /title|name-ru|card-link__text/i.test(cls) && !/tip|header|rating|th-episode|soon/i.test(cls)) title = cleanTitle(text);
    }
    if (!title) {
      var h = win.match(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i);
      if (h) title = cleanTitle(stripTags(h[1]));
    }
    var t;
    for (t = 0; !title && t < c.tags.length; t++) title = cleanTitle(attr(c.tags[t], 'title') || '');
    var img = null;
    var imgRe = /<img\b[^>]*>/gi;
    var im;
    while ((im = imgRe.exec(win))) {
      var src = attr(im[0], 'data-src') || attr(im[0], 'data-original') || attr(im[0], 'src') || '';
      if (!src || /default\.png|blank|spacer|\.svg|^data:/i.test(src)) continue;
      img = { tag: im[0], src: src };
      break;
    }
    if (!title && img) title = cleanTitle(attr(img.tag, 'alt') || '');
    if (!title) {
      var wrap = win.match(/^<div\b[^>]*\btitle=["']([^"']+)["']/i);
      if (wrap) title = cleanTitle(wrap[1]);
    }
    var parts = title.split(/\s+\/\s+/);
    if (!original && parts.length > 1) {
      var p;
      for (p = 1; p < parts.length; p++) if (/[a-z]{3}/i.test(parts[p])) original = parts[p];
    }
    var year = yearIn(win) || yearIn(title) || 0;
    if (!year) {
      var um = pathOf(c.url).match(/[-_]((?:19|20)\d{2})(?:[-_][a-z0-9]{1,3})?\.html$/i);
      if (um) year = Number(um[1]);
    }
    var type = typeOf(stripTags(win).slice(0, 300), c.url);
    return {
      id: c.id,
      url: c.url,
      title: title,
      original: original,
      poster: img ? absUrl(img.src, host) : '',
      year: year ? String(year) : '',
      type: type,
      season: seasonOf(title) || seasonOf(pathOf(c.url).replace(/[-_]/g, ' ')) || 0,
      soon: /th-soon|анонс|скоро\s+вийде/i.test(win)
    };
  }

  function searchCatalog(source, host, query, fetchImpl) {
    var q = String(query || '').trim();
    if (q.length < 2) return Promise.resolve([]);
    var story = encodeURIComponent(q);
    var attempts = source.searchPath ? [['GET', host + source.searchPath + story, null]] : [
      ['POST', host + '/index.php?do=search', 'do=search&subaction=search&search_start=0&full_search=0&result_from=1&story=' + story],
      ['GET', host + '/index.php?do=search&subaction=search&search_start=0&full_search=0&result_from=1&story=' + story, null]
    ];
    var errors = [];
    var answered = false;
    function attempt(i) {
      if (i >= attempts.length) {
        if (answered) return Promise.resolve([]);
        var err = error('Пошук не вдався: ' + errors.join('; '), errors.lastStatus || 0);
        return Promise.reject(err);
      }
      var a = attempts[i];
      var o = { method: a[0], referer: host + '/', accept: 'text/html,*/*' };
      if (a[2]) {
        o.body = a[2];
        o.headers = { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' };
      }
      return fetchImpl(a[1], o).then(function (html) {
        answered = true;
        var list = parseCards(html, source, host);
        if (list.length) return list;
        return attempt(i + 1);
      }, function (e) {
        errors.push(a[0] + ': ' + (e && e.message || e));
        errors.lastStatus = e && e.status || 0;
        return attempt(i + 1);
      });
    }
    return attempt(0);
  }

  function rankDle(items, titles, info) {
    info = info || {};
    var y = Number(info.year) || 0;
    var out = [];
    var i;
    for (i = 0; i < items.length; i++) {
      var copy = {};
      var k;
      for (k in items[i]) if (items[i].hasOwnProperty(k)) copy[k] = items[i][k];
      var s = scoreDle(copy, titles);
      var iy = Number(copy.year) || 0;
      if (y && iy && s > 0) {
        var d = Math.abs(iy - y);
        if (d === 0) s += 8;
        else if (d === 1) s += 4;
        else if (!(info.serial && copy.season > 1 && iy > y)) s -= 12;
      }
      if (info.serial !== undefined && info.serial !== null && copy.type && s > 0) {
        if ((copy.type === 'serial') !== !!info.serial) s -= 15;
      }
      if (copy.soon) s -= 5;
      copy.score = s;
      out.push(copy);
    }
    out.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if ((a.season || 0) !== (b.season || 0)) return (a.season || 0) - (b.season || 0);
      if (y) {
        var da = a.year ? Math.abs(Number(a.year) - y) : 99;
        var db = b.year ? Math.abs(Number(b.year) - y) : 99;
        if (da !== db) return da - db;
      }
      return 0;
    });
    var relevant = [];
    for (i = 0; i < out.length; i++) if (out[i].score >= 50) relevant.push(out[i]);
    /* Повнотекстовий пошук DLE знаходить і випадкові збіги в описах — їх не показуємо. */
    if (!relevant.length) for (i = 0; i < out.length; i++) if (out[i].score >= 30) relevant.push(out[i]);
    /* Сезони одного серіалу показуємо поруч, по порядку. */
    if (relevant.length > 1 && info.serial) {
      var top = baseTitle(altNames(relevant[0])[0]);
      var same = [];
      var rest = [];
      for (i = 0; i < relevant.length; i++) {
        if (relevant[i].score >= relevant[0].score - 15 && baseTitle(altNames(relevant[i])[0]) === top) same.push(relevant[i]);
        else rest.push(relevant[i]);
      }
      same.sort(function (a, b) {
        return (a.season || 1) - (b.season || 1);
      });
      relevant = same.concat(rest);
    }
    return relevant.slice(0, 24);
  }

  function parseYearFromPage(html) {
    var ld = String(html).match(/"dateCreated"\s*:\s*"((?:19|20)\d{2})/);
    var text = stripTags(String(html).replace(/<head[\s\S]*?<\/head>/i, ' '));
    var m = text.match(/(?:^|[^а-яіїєґa-z])(?:Рік|Год|Прем['ʼ’]?єра|Дата виходу)(?: виходу| выхода| випуску)?(?: аніме| фільму| серіалу)?\s*:\s*((?:19|20)\d{2})/i);
    if (m) return Number(m[1]);
    /* Посилання на рік беремо з блоку інформації, а не з бокових списків. */
    var x = String(html).match(/<li\b[^>]*>\s*<span>\s*Рік:?\s*<\/span>\s*<a[^>]*xfsearch\/(?:year|god)\/((?:19|20)\d{2})/i) || String(html).match(/xfsearch\/(?:year|god)\/((?:19|20)\d{2})/);
    if (x) return Number(x[1]);
    if (ld) return Number(ld[1]);
    var title = (String(html).match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
    var t = title.match(/(?:^|\D)((?:19|20)\d{2})(?!\d)/);
    return t ? Number(t[1]) : 0;
  }

  function pageNames(html) {
    var out = [];
    function add(t) {
      var parts = String(t || '').split(/\s+\/\s+/);
      var i;
      for (i = 0; i < parts.length; i++) {
        var n = cleanTitle(stripTags(parts[i]));
        if (n && n.length < 120 && out.indexOf(n) < 0) out.push(n);
      }
    }
    var m;
    var cls = /<(div|span|h2|h3|p)\b[^>]*class=["'][^"']*(original-title|origintitle|oname|orig-title|title-original|alt-title|header-subtitle|foriginal|pmovie__original-title)[^"']*["'][^>]*>([\s\S]*?)<\/\1>/gi;
    while ((m = cls.exec(html))) add(m[3]);
    var h1 = String(html).match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
    if (h1) add(stripTags(h1[1]));
    var field = />\s*(Оригінальна\s+назва|Назва\s+англійською|Англійська\s+назва|Оригінал|Original\s+title|Альтернативна\s+назва)\s*:?\s*(?:<[^>]*>\s*)*([^<]{2,120})/gi;
    while ((m = field.exec(html))) add(m[2]);
    return out;
  }

  var PLAYER_SKIP = /youtube|youtu\.be|vimeo|facebook|twitter|t\.me|telegram|google|doubleclick|\/trailers?\/|trailer|\.(js|css|png|jpe?g|webp|gif|svg|ico)(\?|$)/i;
  var PLAYER_URL = /(?:https?:)?\/\/(?:[a-z0-9-]+\.)*(?:ashdi\.vip|tortuga\.[a-z]+|zetvideo\.net|[a-z0-9-]*hdvb[a-z0-9-]*\.[a-z]+|moonanime\.[a-z]+|monstro\.[a-z]+)\/[^"'\s<>\\]+/gi;

  function parsePlayersOnPage(html, host, source) {
    html = String(html || '');
    var iframes = [];
    var seen = [];
    var trailer = false;
    function add(src) {
      if (!src || iframes.indexOf(src) >= 0) return;
      var h = hostOf(src);
      if (h && seen.indexOf(h) < 0) seen.push(h);
      if (PLAYER_SKIP.test(src)) {
        if (/youtube|youtu\.be|trailer/i.test(src)) trailer = true;
        return;
      }
      if (sameSite(src, source, host) && !/player|embed|video|iframe/i.test(pathOf(src))) return;
      iframes.push(src);
    }
    var re = /<iframe\b[^>]*>/gi;
    var m;
    while ((m = re.exec(html))) add(absUrl(attr(m[0], 'data-src') || attr(m[0], 'src') || '', host));
    var loose = html.match(PLAYER_URL) || [];
    var i;
    for (i = 0; i < loose.length; i++) add(absUrl(loose[i].replace(/&amp;/g, '&'), host));
    var playlist = null;
    var ajax = html.match(/<div\b[^>]*class=["'][^"']*playlists-ajax[^"']*["'][^>]*>/i);
    if (ajax) {
      var nid = attr(ajax[0], 'data-news_id');
      if (nid) playlist = { newsId: nid, xfield: attr(ajax[0], 'data-xfname') || 'playlist' };
    }
    return { iframes: iframes, seen: seen, trailer: trailer, playlist: playlist };
  }

  /* Плейлист DLE (playlists.php): <li data-id="0_1">Озвучка</li> … <li data-file data-id>Серія</li> */
  function parsePlaylistHtml(body, host) {
    var labels = {};
    var eps = [];
    var re = /<li\b([^>]*)>([\s\S]*?)<\/li>/gi;
    var m;
    while ((m = re.exec(String(body || '')))) {
      var open = '<li' + m[1] + '>';
      var file = attr(open, 'data-file');
      var id = attr(open, 'data-id');
      var text = stripTags(m[2]);
      if (file !== null) eps.push({ id: id || '', voice: attr(open, 'data-voice') || '', title: text, file: absUrl(file, host) });
      else if (id !== null) labels[id] = text;
    }
    var out = [];
    var i;
    for (i = 0; i < eps.length; i++) {
      var ep = eps[i];
      if (!ep.file || !/^https?:\/\/[^\/]+\.[a-z]{2,}\//i.test(ep.file)) continue;
      if (/трейлер|trailer/i.test(ep.title)) continue;
      var parts = ep.id ? ep.id.split('_') : [];
      var names = [];
      var player = '';
      var season = 0;
      var j;
      for (j = 1; j <= parts.length; j++) {
        var label = labels[parts.slice(0, j).join('_')];
        if (!label) continue;
        label = label.trim();
        if (/^плеєр\s+/i.test(label) || /^player\s+/i.test(label)) {
          player = label.replace(/^(плеєр|player)\s+/i, '').replace(/\s*\([^)]*\)\s*$/, '').trim();
          continue;
        }
        if (seasonOf(label) && !season) {
          season = seasonOf(label);
          continue;
        }
        /* «1-200 серія», «201–400» — лише сторінка списку, не окрема озвучка. */
        if (/^\d+\s*[-–]\s*\d+(\s*(сері[яї]?|епізод[иі]?|ep\.?))?$/i.test(label)) continue;
        if (/^(озвучування|озвучка|озвучення|озвучено)$/i.test(label)) continue;
        if (/^субтитри$/i.test(label)) label = 'Субтитри';
        if (names.indexOf(label) < 0) names.push(label);
      }
      if (ep.voice && names.indexOf(ep.voice) < 0) names.push(ep.voice);
      out.push({
        voice: names.join(' · '),
        player: player ? player.charAt(0) + player.slice(1).toLowerCase() : playerName(ep.file),
        season: season || seasonOf(ep.title) || 0,
        episode: episodeOf(ep.title),
        title: ep.title,
        file: ep.file
      });
    }
    return out;
  }

  /* UAFlix: окремі сторінки серій …/season-1-episode-2/ і сезонів …/sezon-2/ */
  function parseEpisodeLinks(html, host, pageUrl) {
    var base = pathOf(pageUrl).replace(/\/+$/, '');
    var episodes = [];
    var seasonPages = [];
    var seen = {};
    var re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
    var m;
    while ((m = re.exec(String(html || '')))) {
      var href = attr('<a' + m[1] + '>', 'href');
      if (!href) continue;
      var url = absUrl(href, host);
      var path = pathOf(url);
      var ep = path.match(/season-(\d+)-episode-(\d+)\/?$/i);
      if (ep) {
        if (base && path.indexOf(base + '/') !== 0 && path.replace(/\/season-\d+-episode-\d+\/?$/i, '').replace(/\/sezon-\d+$/, '') !== base.replace(/\/sezon-\d+$/, '')) continue;
        if (seen[url]) continue;
        seen[url] = true;
        var inner = m[2];
        var label = stripTags((inner.match(/class=["'][^"']*vi-rate[^"']*["'][^>]*>([\s\S]*?)<\/div>/i) || [])[1] || '');
        var title = stripTags((inner.match(/class=["'][^"']*vi-title[^"']*["'][^>]*>([\s\S]*?)<\/div>/i) || [])[1] || '');
        episodes.push({ season: Number(ep[1]), episode: Number(ep[2]), page: url, title: title, label: label });
        continue;
      }
      if (/\/(sezon|season)-\d+\/?$/i.test(path) && seasonPages.indexOf(url) < 0 && path.indexOf(base.replace(/\/(sezon|season)-\d+$/i, '')) === 0) seasonPages.push(url);
    }
    return { episodes: episodes, seasonPages: seasonPages };
  }

  function parseTitlePage(html, url, source, host) {
    html = String(html || '');
    var h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
    var og = html.match(/<meta[^>]+property=["']og:title["'][^>]*>/i);
    var title = h1 ? cleanTitle(stripTags(h1[1])) : '';
    if (!title && og) title = cleanTitle(attr(og[0], 'content') || '');
    title = title.replace(/\s*\((?:19|20)\d{2}\)\s*$/, '');
    var names = pageNames(html);
    var original = '';
    var i;
    for (i = 0; i < names.length; i++) {
      if (/[a-z]{3}/i.test(names[i]) && !/[\u0400-\u04ff]/.test(names[i])) {
        original = names[i];
        break;
      }
    }
    var ogImg = html.match(/<meta[^>]+property=["']og:image["'][^>]*>/i);
    var poster = ogImg ? absUrl(attr(ogImg[0], 'content'), host) : '';
    var desc = html.match(/<meta[^>]+(?:property=["']og:description["']|name=["']description["'])[^>]*>/i);
    var genre = stripTags((html.match(/(Жанр|Тип|Категорія)\s*:?\s*(<[^>]*>\s*)*[^<]{0,60}/i) || [''])[0]);
    var head = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
    var type = typeOf('', url) || typeOf(genre + ' ' + stripTags(head), '') || (/"@type"\s*:\s*"TVSeries"/.test(html) ? 'serial' : /"@type"\s*:\s*"Movie"/.test(html) ? 'film' : '');
    var players = parsePlayersOnPage(html, host, source);
    if (/tabs_link-tr|class=["'][^"']*to_trailer|title=["']Трейлер/i.test(html)) players.trailer = true;
    var text = stripTags(html.replace(/<head[\s\S]*?<\/head>/i, ' ').replace(/<script[\s\S]*?<\/script>/gi, ' ')).slice(0, 60000);
    return {
      url: url,
      title: title,
      original: original,
      names: names,
      year: parseYearFromPage(html) ? String(parseYearFromPage(html)) : '',
      poster: poster,
      description: desc ? decodeEntities(attr(desc[0], 'content') || '').slice(0, 500) : '',
      type: type,
      season: seasonOf(title) || 0,
      players: players,
      inline: /new\s+Playerjs|Playerjs\(/i.test(html) ? parsePlayerjs(html) : null,
      episodeLinks: parseEpisodeLinks(html, host, url),
      loginHash: (html.match(/dle_login_hash\s*=\s*['"]([^'"]+)['"]/) || [])[1] || '',
      loginWall: /пройдіть\s+авторизацію|змініть\s+країну|увійдіть,?\s+щоб\s+дивитис|доступн\w*\s+лише\s+(для\s+)?зареєстрован/i.test(text),
      soon: /скоро\s+(на\s+сайті|вийде)|очікуєм|th-soon|анонс/i.test(text.slice(0, 20000))
    };
  }

  function itemsFromFolders(folders, fallbackVoice, season, playerUrl) {
    var out = [];
    var i;
    for (i = 0; i < folders.length; i++) {
      var f = folders[i];
      var voiceParts = [];
      var s = 0;
      var j;
      for (j = 0; j < f.path.length; j++) {
        var part = f.path[j];
        if (seasonOf(part)) s = seasonOf(part);
        else if (part) voiceParts.push(part);
      }
      var stream = toStream(f.file, f.subtitle);
      if (!stream) continue;
      stream.player = playerName(playerUrl);
      stream.referer = originOf(playerUrl) + '/';
      out.push({
        voice: voiceParts.join(' · ') || fallbackVoice,
        genericVoice: !voiceParts.length,
        player: playerName(playerUrl),
        season: s || season || 0,
        episode: episodeOf(f.title),
        title: f.title,
        poster: f.poster || '',
        stream: stream,
        file: playerUrl
      });
    }
    return out;
  }

  /* Дерево для інтерфейсу: сезони → озвучки → серії → джерела (плеєри). */
  function buildTree(items, fallbackTitle) {
    var seasons = [];
    var sIndex = {};
    var i;
    for (i = 0; i < items.length; i++) {
      var it = items[i];
      var sk = String(it.season || 0);
      if (!sIndex[sk]) {
        sIndex[sk] = { season: it.season || 0, voices: [], vIndex: {} };
        seasons.push(sIndex[sk]);
      }
      var season = sIndex[sk];
      var vname = it.voice || 'Українська';
      if (!season.vIndex[vname]) {
        season.vIndex[vname] = { name: vname, players: [], episodes: [], eIndex: {} };
        season.voices.push(season.vIndex[vname]);
      }
      var voice = season.vIndex[vname];
      if (it.player && voice.players.indexOf(it.player) < 0) voice.players.push(it.player);
      var ek = it.episode ? 'e' + it.episode : 't' + (it.title || fallbackTitle || '');
      if (!voice.eIndex[ek]) {
        voice.eIndex[ek] = { episode: it.episode || 0, title: it.episode ? 'Серія ' + it.episode : (it.title || fallbackTitle || 'Відео'), poster: it.poster || '', sources: [] };
        voice.episodes.push(voice.eIndex[ek]);
      }
      voice.eIndex[ek].sources.push(it);
    }
    /* Сезон 0 (запасні iframe без сезону) — у кінець, якщо є справжні сезони. */
    seasons.sort(function (a, b) {
      var aa = a.season || 9999;
      var bb = b.season || 9999;
      return aa - bb;
    });
    for (i = 0; i < seasons.length; i++) {
      var v;
      for (v = 0; v < seasons[i].voices.length; v++) {
        var vo = seasons[i].voices[v];
        vo.episodes.sort(function (a, b) {
          return (a.episode || 1e6) - (b.episode || 1e6);
        });
        var e;
        for (e = 0; e < vo.episodes.length; e++) {
          vo.episodes[e].sources.sort(function (a, b) {
            return playerRank(a.player) - playerRank(b.player);
          });
        }
        delete vo.eIndex;
      }
      delete seasons[i].vIndex;
    }
    return seasons;
  }

  function fetchPlaylistAjax(ctx, page, html) {
    var pl = page.players.playlist;
    var url = ctx.host + '/engine/ajax/playlists.php?news_id=' + encodeURIComponent(pl.newsId) + '&xfield=' + encodeURIComponent(pl.xfield) + (page.loginHash ? '&user_hash=' + encodeURIComponent(page.loginHash) : '') + '&time=' + Date.now();
    return ctx.get(url, { referer: page.url, accept: 'application/json, text/javascript, */*', headers: { 'X-Requested-With': 'XMLHttpRequest' }, nocache: true }).then(function (text) {
      var data = null;
      try {
        data = JSON.parse(text);
      } catch (e) {
        return { body: text };
      }
      if (data && data.success === false) return { body: '', error: 'плейлист: ' + (data.message || 'відмова сайту') };
      return { body: data ? String(data.response || '') : '' };
    });
  }

  function loadDleTitle(ctx, url) {
    return ctx.get(url, { referer: ctx.host + '/' }).then(function (html) {
      var page = parseTitlePage(html, url, ctx.source, ctx.host);
      var items = [];
      var notes = [];
      var name = ctx.source.name;
      function finish() {
        var i;
        for (i = 0; i < items.length; i++) if (!items[i].season && page.season && (items[i].episode || page.type === 'serial')) items[i].season = page.season;
        /* Фільм з кількома варіантами (озвучки/плеєри): назва серії = назва фільму. */
        var serialLike = false;
        for (i = 0; i < items.length; i++) if (items[i].episode || items[i].season) serialLike = true;
        if (!serialLike) {
          for (i = 0; i < items.length; i++) {
            var vt = cleanTitle(String(items[i].title || '').trim()).replace(/^не\s+визначено$/i, 'Озвучка не вказана');
            var generic = !items[i].voice || items[i].voice === name || items[i].genericVoice;
            if (generic && vt && vt !== page.title && baseTitle(vt) !== baseTitle(page.title) && !/^(фільм|відео|плеєр\s*\d*)$/i.test(vt)) {
              items[i].voice = (items[i].voice && items[i].voice !== name && /^Плеєр \d/.test(items[i].voice) ? items[i].voice + ' · ' : '') + vt;
            }
            items[i].title = page.title;
            items[i].episode = 0;
          }
        }
        page.items = items;
        page.serial = serialLike || page.type === 'serial';
        page.tree = buildTree(items, page.title);
        page.notes = notes;
        if (!items.length) {
          var reason;
          var status = 404;
          if (page.loginWall) {
            reason = name + ': сайт показує лише трейлер — відео доступне з українського IP або після входу в акаунт';
            status = 451;
          } else if (page.players.trailer || page.soon || (ctx.source.geo && !notes.length)) {
            reason = name + ': на сторінці лише трейлер — відео ще не вийшло або сайт не показує його з цієї мережі (лише з українського IP)';
            status = 451;
          } else {
            reason = name + ': відео на сторінці не знайдено' + (notes.length ? ' (' + notes.join('; ') + ')' : '');
          }
          var err = error(reason, status);
          err.geo = status === 451;
          err.page = page;
          throw err;
        }
        return page;
      }
      function fromIframes() {
        var list = page.players.iframes.slice(0, 6);
        var n = 0;
        function next(i) {
          if (i >= list.length) return Promise.resolve();
          var src = ctx.rewrite ? ctx.rewrite(list[i]) : list[i];
          var kind = playerKind(src);
          n++;
          var label = list.length > 1 ? 'Плеєр ' + n + ' · ' + playerName(src) : playerName(src);
          if (kind === 'moon' || kind === 'fenix' || kind === 'direct') {
            items.push({ voice: label, player: playerName(src), season: page.season, episode: 0, title: page.title, file: src });
            return next(i + 1);
          }
          return ctx.get(src, { referer: page.url, player: true, headers: { 'User-Agent': BROWSER_UA } }).then(function (body) {
            var p = parsePlayerjs(body);
            if (p && p.folders && p.folders.length) {
              items = items.concat(itemsFromFolders(p.folders, label, page.season, src));
            } else if (p && p.file) {
              var st = toStream(p.file, p.subtitle);
              if (st) {
                st.player = playerName(src);
                st.referer = originOf(src) + '/';
                items.push({ voice: label, player: playerName(src), season: page.season, episode: 0, title: page.title, stream: st, file: src, poster: p.poster || '' });
              } else notes.push(playerName(src) + ': порожнє посилання');
            } else if (/Контент недоступний|Плеєр недоступний|File not found|Video not found/i.test(String(body).slice(0, 20000))) {
              notes.push(playerName(src) + ': контент недоступний');
            } else {
              items.push({ voice: label, player: playerName(src), season: page.season, episode: 0, title: page.title, file: src });
            }
          }, function (e) {
            notes.push(playerName(src) + ': ' + (e && e.message || 'помилка'));
            items.push({ voice: label, player: playerName(src), season: page.season, episode: 0, title: page.title, file: src });
          }).then(function () {
            return next(i + 1);
          });
        }
        return next(0);
      }
      function fromEpisodeLinks() {
        var found = page.episodeLinks;
        var eps = found.episodes.slice();
        var pages = found.seasonPages.slice(0, 20);
        function more(i) {
          if (i >= pages.length) return Promise.resolve();
          if (pages[i] === url) return more(i + 1);
          return ctx.get(pages[i], { referer: url }).then(function (h) {
            eps = eps.concat(parseEpisodeLinks(h, ctx.host, pages[i]).episodes);
          }, function () {}).then(function () {
            return more(i + 1);
          });
        }
        return more(0).then(function () {
          var seen = {};
          var i;
          for (i = 0; i < eps.length; i++) {
            if (seen[eps[i].page]) continue;
            seen[eps[i].page] = true;
            items.push({ voice: name, player: name, season: eps[i].season, episode: eps[i].episode, title: 'Серія ' + eps[i].episode + (eps[i].label ? ' · ' + eps[i].label : ''), page: eps[i].page });
          }
        });
      }
      var chain = Promise.resolve();
      if (page.players.playlist) {
        chain = fetchPlaylistAjax(ctx, page, html).then(function (got) {
          if (got.error) notes.push(got.error);
          items = items.concat(parsePlaylistHtml(got.body, ctx.host));
        }, function (e) {
          notes.push('плейлист: ' + (e && e.message || 'помилка'));
        });
      }
      return chain.then(function () {
        if (!items.length && page.episodeLinks.episodes.length) return fromEpisodeLinks();
      }).then(function () {
        if (!items.length && page.inline) {
          if (page.inline.folders) items = items.concat(itemsFromFolders(page.inline.folders, name, page.season, url));
          else if (page.inline.file) {
            var st = toStream(page.inline.file, page.inline.subtitle);
            if (st) items.push({ voice: name, player: name, season: page.season, episode: 0, title: page.title, stream: st, file: url });
          }
        }
        if (!items.length && page.players.iframes.length) return fromIframes();
      }).then(finish);
    });
  }

  /* Одне джерело серії → потік. item.stream уже готовий; item.file — iframe плеєра;
     item.page — окрема сторінка серії (UAFlix). */
  function resolveDleFile(ctx, item, selection) {
    if (item.stream && item.stream.url) {
      var s = {};
      var k;
      for (k in item.stream) if (item.stream.hasOwnProperty(k)) s[k] = item.stream[k];
      return Promise.resolve(s);
    }
    var sel = selection || { season: item.season, episode: item.episode, voice: item.voice };
    if (item.page) {
      return ctx.get(item.page, { referer: ctx.host + '/' }).then(function (html) {
        var players = parsePlayersOnPage(html, ctx.host, ctx.source);
        var inline = /new\s+Playerjs|Playerjs\(/i.test(html) ? playerStreamFromHtml(html, item.page, sel) : null;
        if (inline) return inline;
        if (!players.iframes.length) {
          var e = error(ctx.source.name + ': для цієї серії сайт показує лише трейлер — серії він відкриває з українського IP або після входу в акаунт', 451);
          e.geo = true;
          throw e;
        }
        return resolveFirst(players.iframes, 0, null, item.page, sel);
      });
    }
    if (!item.file) return Promise.reject(error('Порожнє посилання на відео', 404));
    return resolveVideo(ctx.rewrite ? ctx.rewrite(item.file) : item.file, { fetchText: ctx.fetchPlayer, referer: ctx.titleUrl || (ctx.host + '/'), selection: sel });

    function resolveFirst(list, i, lastExternal, referer, sel2) {
      if (i >= list.length || i >= 6) {
        if (lastExternal) return Promise.resolve(lastExternal);
        return Promise.reject(error('Не вдалося отримати відео', 404));
      }
      return resolveVideo(ctx.rewrite ? ctx.rewrite(list[i]) : list[i], { fetchText: ctx.fetchPlayer, referer: referer, selection: sel2 }).then(function (st) {
        if (st && st.url && !st.external) return st;
        return resolveFirst(list, i + 1, st && st.url ? st : lastExternal, referer, sel2);
      }, function () {
        return resolveFirst(list, i + 1, lastExternal, referer, sel2);
      });
    }
  }

  /* Серія з кількома джерелами (плеєрами): перше, що дало прямий потік. */
  function resolveEpisode(ctx, episode) {
    var list = episode.sources || [];
    function attempt(i, lastExternal, lastError) {
      if (i >= list.length) {
        if (lastExternal) return Promise.resolve(lastExternal);
        return Promise.reject(lastError || error('Не вдалося отримати відео', 404));
      }
      return resolveDleFile(ctx, list[i]).then(function (st) {
        if (st && st.url && !st.external) return st;
        return attempt(i + 1, st && st.url ? st : lastExternal, lastError);
      }, function (e) {
        debug('джерело', list[i].player, e && e.message);
        return attempt(i + 1, lastExternal, e);
      });
    }
    return attempt(0, null, null);
  }

  function isNetworkError(e) {
    var st = e && e.status;
    return !st || st === 408 || st === 502 || st === 503 || st === 504 || st === 520 || st === 521 || st === 522 || st === 523 || st === 524 || st === 525 || st === 526;
  }

  /* Клієнт DLE-джерела. opts: host (дзеркало з налаштувань), fetchText, cookie (рядок), jar. */
  function createDleClient(source, opts) {
    opts = opts || {};
    var base = trimSlash(opts.host || source.host);
    var hosts = [base];
    var i;
    for (i = 0; i < (source.mirrors || []).length; i++) if (hosts.indexOf(trimSlash(source.mirrors[i])) < 0) hosts.push(trimSlash(source.mirrors[i]));
    if (hosts.indexOf(trimSlash(source.host)) < 0) hosts.push(trimSlash(source.host));
    var fetchImpl = opts.fetchText || fetchText;
    var jar = opts.jar || createCookieJar();
    if (opts.cookie) jar.set(base, opts.cookie);
    var cache = createCache(CACHE_MAX, CACHE_TTL);
    var ctx = {
      source: source,
      host: base,
      hosts: hosts,
      jar: jar,
      rewrite: opts.rewrite || null,
      titleUrl: ''
    };

    function request(url, o) {
      o = o || {};
      var own = sameSite(url, source, ctx.host);
      var init = {
        method: o.method || 'GET',
        referer: o.referer || (ctx.host + '/'),
        origin: originOf(o.referer || ctx.host),
        accept: o.accept || 'text/html,application/xhtml+xml,*/*;q=0.8',
        timeout: opts.timeout || TIMEOUT,
        headers: { 'User-Agent': BROWSER_UA },
        withCredentials: own,
        player: !!o.player
      };
      if (own) init.jar = jar;
      if (o.body) init.body = o.body;
      var hk;
      if (o.headers) for (hk in o.headers) if (o.headers.hasOwnProperty(hk)) init.headers[hk] = o.headers[hk];
      return fetchImpl(url, init);
    }

    ctx.get = function (url, o) {
      o = o || {};
      if (o.nocache || o.method === 'POST') return request(url, o);
      var key = 'GET ' + url;
      var hit = cache.get(key);
      if (hit) return hit;
      var p = request(url, o);
      cache.set(key, p);
      p.then(function () {}, function () {
        if (cache.get(key) === p) cache.del(key);
      });
      return p;
    };
    ctx.fetchPlayer = function (url, o) {
      var merged = {};
      var k;
      for (k in (o || {})) if (o.hasOwnProperty(k)) merged[k] = o[k];
      merged.player = true;
      if (!merged.headers) merged.headers = {};
      merged.headers['User-Agent'] = BROWSER_UA;
      return fetchImpl(url, merged);
    };

    var searches = createCache(CACHE_MAX, CACHE_TTL);

    function searchOn(host, q) {
      return searchCatalog(source, host, q, function (url, o) {
        o.referer = host + '/';
        return request(url, o);
      });
    }

    /* Пошук з переходом на дзеркало, якщо основна адреса не відповідає. */
    function search(q) {
      var key = String(q || '').toLowerCase().trim();
      var hit = searches.get(key);
      if (hit) return hit;
      function tryHost(i, lastErr) {
        if (i >= hosts.length) return Promise.reject(lastErr || error(source.name + ' недоступний', 0));
        var h = hosts[i];
        if (i > 0 && h === hosts[0]) return tryHost(i + 1, lastErr);
        return searchOn(h, q).then(function (list) {
          if (h !== ctx.host) {
            debug(source.name, 'перейшов на дзеркало', h);
            ctx.host = h;
            hosts = [h].concat(hosts.filter(function (x) {
              return x !== h;
            }));
          }
          return list;
        }, function (e) {
          if (!isNetworkError(e)) throw e;
          return tryHost(i + 1, e);
        });
      }
      var p = tryHost(0, null);
      searches.set(key, p);
      p.then(function () {}, function () {
        if (searches.get(key) === p) searches.del(key);
      });
      return p;
    }

    /* Пошук за кількома назвами картки + рік/тип, нормалізація й відсів нерелевантного. */
    function searchAllDle(queries, info) {
      info = info || {};
      var variants = titleVariants(queries);
      var titles = variants.match;
      if (!titles.length) return Promise.resolve([]);
      var found = {};
      var order = [];
      var lastError = null;
      var list = variants.search;
      function step(i) {
        if (i >= list.length) return Promise.resolve();
        var y = Number(info.year) || 0;
        var k;
        for (k in found) {
          if (found.hasOwnProperty(k) && found[k].score >= 100 && (!y || !found[k].year || Math.abs(Number(found[k].year) - y) <= 1)) return Promise.resolve();
        }
        return search(list[i]).then(function (rows) {
          var r;
          for (r = 0; r < rows.length; r++) {
            if (!found[rows[r].id]) {
              found[rows[r].id] = rows[r];
              found[rows[r].id].score = scoreDle(rows[r], titles);
              order.push(rows[r].id);
            }
          }
        }, function (e) {
          lastError = e;
        }).then(function () {
          return step(i + 1);
        });
      }
      return step(0).then(function () {
        var all = [];
        var j;
        for (j = 0; j < order.length; j++) all.push(found[order[j]]);
        if (!all.length) {
          if (lastError) throw lastError;
          return [];
        }
        var exact = false;
        for (j = 0; j < all.length; j++) if (all[j].score >= 100) exact = true;
        if (exact) return rankDle(all, titles, info);
        /* Немає точного збігу: доберемо оригінальні назви й рік зі сторінок кандидатів. */
        var cand = all.slice().sort(function (a, b) {
          return b.score - a.score;
        }).slice(0, 5);
        return Promise.all(cand.map(function (c) {
          return ctx.get(c.url, {}).then(function (html) {
            var names = pageNames(html);
            c.names = names;
            if (!c.original) {
              var n;
              for (n = 0; n < names.length; n++) if (/[a-z]{3}/i.test(names[n]) && !/[\u0400-\u04ff]/.test(names[n])) {
                c.original = names[n];
                break;
              }
            }
            var yy = parseYearFromPage(html);
            if (yy) c.year = String(yy);
            if (!c.type) c.type = parseTitlePage(html, c.url, source, ctx.host).type;
          }, function () {});
        })).then(function () {
          return rankDle(all, titles, info);
        });
      });
    }

    function title(url) {
      ctx.titleUrl = url;
      return loadDleTitle(ctx, url);
    }

    function play(episode, titleUrl) {
      if (titleUrl) ctx.titleUrl = titleUrl;
      return resolveEpisode(ctx, episode);
    }

    return {
      source: source,
      ctx: ctx,
      host: function () {
        return ctx.host;
      },
      search: search,
      searchAll: searchAllDle,
      title: title,
      play: play,
      resolveItem: function (item, titleUrl) {
        if (titleUrl) ctx.titleUrl = titleUrl;
        return resolveDleFile(ctx, item);
      }
    };
  }

  var api = {
    version: VERSION,
    SOURCES: SOURCES,
    fetchText: fetchText,
    createClient: createClient,
    searchAll: searchAll,
    rankResults: rankResults,
    resolveVideo: resolveVideo,
    decodeMoonPage: decodeMoonPage,
    jsInflate: jsInflate,
    posterUrl: posterUrl,
    movieQueries: movieQueries,
    movieYear: movieYear,
    playerKind: playerKind,
    movieSerial: movieSerial,
    sourceConfig: sourceConfig,
    createCookieJar: createCookieJar,
    createDleClient: createDleClient,
    searchCatalog: searchCatalog,
    parseCards: parseCards,
    rankDle: rankDle,
    scoreDle: scoreDle,
    titleVariants: titleVariants,
    loadDleTitle: loadDleTitle,
    parsePlaylistHtml: parsePlaylistHtml,
    buildTree: buildTree,
    resolveDleFile: resolveDleFile,
    resolveEpisode: resolveEpisode,
    resolvePlayerjs: resolvePlayerjs,
    parsePlayerjs: parsePlayerjs,
    decodePlayerjs: decodePlayerjs,
    setInflateMode: function (mode) {
      inflateMode = mode || 'auto';
    }
  };

  if (isNode()) module.exports = api;

  var ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
  var CSS = '<style id="uas-style">' +
    '.uas-btn svg{width:1.2em;height:1.2em;fill:currentColor;margin-right:.4em;vertical-align:-.15em}' +
    '.uas-online{background:#10140f}' +
    '.uas-online__body{padding:1.2em 1.6em 2em}' +
    '.uas-online__head{margin:0 0 1em}' +
    '.uas-online__title{font-size:1.55em;font-weight:700;line-height:1.15}' +
    '.uas-online__sub{margin-top:.35em;color:rgba(255,255,255,.62);font-size:.95em}' +
    '.uas-online__row{display:flex;align-items:center;margin:0 0 .7em;padding:.7em;border-radius:.8em;background:rgba(255,255,255,.06)}' +
    '.uas-online__row.focus{background:#fff;color:#14180f}' +
    '.uas-online__row.focus .uas-online__meta{color:#3c4634}' +
    '.uas-online__poster{width:3.2em;height:4.6em;object-fit:cover;border-radius:.45em;margin-right:.9em;background:#1c2418;flex-shrink:0}' +
    '.uas-online__name{font-size:1.12em;font-weight:650}' +
    '.uas-online__meta{margin-top:.2em;color:rgba(255,255,255,.55);font-size:.88em}' +
    '.uas-online__badge{display:inline-block;margin-left:.45em;padding:.05em .4em;border:1px solid currentColor;border-radius:.3em;font-size:.78em}' +
    '.uas-online__empty{padding:1.6em 0;color:rgba(255,255,255,.7);line-height:1.45}' +
    '.uas-online__back,.uas-online__chip{display:inline-block;margin:0 .55em .7em 0;padding:.55em 1.1em;border-radius:1.2em;background:rgba(255,255,255,.1)}' +
    '.uas-online__chip--on{background:rgba(255,255,255,.28)}' +
    '.uas-online__back.focus,.uas-online__chip.focus{background:#fff;color:#14180f}' +
    '.uas-online__grid{display:flex;flex-wrap:wrap;margin:.4em -.35em 0}' +
    '.uas-online__ep{width:calc(20% - .7em);margin:0 .35em .8em;text-align:center}' +
    '.uas-online__thumb{position:relative;padding-top:62%;border-radius:.7em;background:#1c2418 center/cover no-repeat}' +
    '.uas-online__num{position:absolute;left:0;right:0;top:50%;margin-top:-.6em;font-size:1.35em;font-weight:800}' +
    '.uas-online__ep.focus .uas-online__thumb{box-shadow:0 0 0 .18em #fff}' +
    '.uas-online__ep-title{margin-top:.35em;font-size:.86em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '</style>';

  function install() {
    if (!root || !root.Lampa || root.Lampa.ua_sources_booted) return;
    if (typeof root.$ === 'undefined' && typeof $ === 'undefined') return;
    var $jq = typeof $ !== 'undefined' ? $ : root.$;
    var Lampa = root.Lampa;
    root.Lampa.ua_sources_booted = true;

    function setting(key, fallback) {
      try {
        var v = Lampa.Storage.get(key, fallback);
        return v === undefined || v === null || v === '' ? fallback : v;
      } catch (e) {
        return fallback;
      }
    }

    function enabled(id) {
      var v = setting('uas_src_' + id, true);
      return v !== false && v !== 'false' && v !== 0 && v !== '0';
    }

    function hostFor(id, fallback) {
      var custom = String(setting('uas_host_' + id, '') || '').trim();
      return trimSlash(custom || fallback);
    }

    function noty(text) {
      try {
        if (Lampa.Noty && Lampa.Noty.show) Lampa.Noty.show(String(text));
      } catch (e) {}
      debug(text);
    }

    /* Вбудований CORS-проксі: потрібен на iOS, у браузері, на Tizen/webOS —
       там сайти без Access-Control-Allow-Origin блокуються. На Android іде напряму. */
    var DEFAULT_PROXY = 'https://lampa-ua-proxy.treamz.me/';

    function nativeApp() {
      try {
        if (Lampa.Platform && Lampa.Platform.is && Lampa.Platform.is('android')) return true;
      } catch (e) {}
      return false;
    }

    function builtinProxy() {
      var p = String(setting('uas_proxy', '') || '').trim();
      if (p === 'off' || p === '-') return false;
      if (p) return false;
      return !nativeApp();
    }

    /* Запит через вбудований проксі: заголовки, які браузер не дає ставити, ідуть як X-*. */
    function proxyFetch(url, options) {
      var target = DEFAULT_PROXY + '?url=' + encodeURIComponent(url);
      var headers = {
        'X-Referer': options.referer || (originOf(url) + '/'),
        'Accept': options.accept || '*/*'
      };
      if (options.origin) headers['X-Origin'] = options.origin;
      if (options.headers) {
        var hk;
        for (hk in options.headers) {
          if (!options.headers.hasOwnProperty(hk)) continue;
          if (/^referer$/i.test(hk)) headers['X-Referer'] = options.headers[hk];
          else if (/^origin$/i.test(hk)) headers['X-Origin'] = options.headers[hk];
          else if (/^(content-type|x-requested-with|accept)$/i.test(hk)) headers[hk] = options.headers[hk];
        }
      }
      if (options.body && !headers['Content-Type'] && !headers['content-type']) headers['Content-Type'] = 'application/json';
      var cookie = [options.cookie || '', options.jar ? options.jar.header(url) : ''].filter(Boolean).join('; ');
      if (cookie) headers['X-Cookie'] = cookie;
      return new Promise(function (resolve, reject) {
        var xhr = new XMLHttpRequest();
        var finished = false;
        var timer = setTimeout(function () {
          if (finished) return;
          finished = true;
          try { xhr.abort(); } catch (e) {}
          reject(error('Час очікування вичерпано', 408));
        }, options.timeout || TIMEOUT);
        xhr.open(options.body ? 'POST' : (options.method || 'GET'), target, true);
        var h;
        for (h in headers) if (headers.hasOwnProperty(h)) {
          try { xhr.setRequestHeader(h, headers[h]); } catch (e) {}
        }
        xhr.onload = function () {
          if (finished) return;
          finished = true;
          clearTimeout(timer);
          try {
            var sc = xhr.getResponseHeader('X-Set-Cookie');
            if (sc && options.jar) options.jar.set(url, sc);
          } catch (e) {}
          if (xhr.status >= 200 && xhr.status < 400) resolve(xhr.responseText);
          else reject(error(hostOf(url) + ': HTTP ' + xhr.status, xhr.status));
        };
        xhr.onerror = function () {
          if (finished) return;
          finished = true;
          clearTimeout(timer);
          reject(error('Немає з\'єднання з проксі', 0));
        };
        xhr.send(options.body || null);
      });
    }

    function applyProxy(url) {
      var p = String(setting('uas_proxy', '') || '').trim();
      if (!p || p === 'off' || p === '-') return url;
      if (p.indexOf('{url}') >= 0) return p.replace('{url}', encodeURIComponent(url));
      return trimSlash(p) + (p.indexOf('?') >= 0 ? '&url=' : '?url=') + encodeURIComponent(url);
    }

    function lampaFetchText(url, options) {
      options = options || {};
      if (builtinProxy() && typeof XMLHttpRequest !== 'undefined') {
        proxyMode = true;
        return proxyFetch(url, options);
      }
      var target = applyProxy(url);
      if (!Lampa.Reguest) return fetchText(target, options);
      return new Promise(function (resolve, reject) {
        var methods = [];
        try {
          var probe = new Lampa.Reguest();
          if (typeof probe['native'] === 'function') methods.push('native');
          if (typeof probe.silent === 'function') methods.push('silent');
        } catch (e) {}
        methods.push('fetch');
        var errors = [];
        var lastStatus = 0;
        function attempt(i) {
          if (i >= methods.length) {
            reject(error(errors.join('; ') || 'Немає з\'єднання', lastStatus));
            return;
          }
          if (methods[i] === 'fetch') {
            fetchText(target, options).then(resolve, function (err) {
              errors.push(err && err.message || 'fetch');
              lastStatus = err && err.status || lastStatus;
              attempt(i + 1);
            });
            return;
          }
          var net = new Lampa.Reguest();
          net.timeout(options.timeout || TIMEOUT);
          var headers = {
            'User-Agent': UA,
            'Accept': options.accept || '*/*',
            'Referer': options.referer || (originOf(url) + '/'),
            'Origin': options.origin || originOf(url) || ANIMEON,
            'Accept-Language': 'uk-UA,uk;q=0.9,en;q=0.8'
          };
          if (options.headers) {
            var hk;
            for (hk in options.headers) if (options.headers.hasOwnProperty(hk)) headers[hk] = options.headers[hk];
          }
          if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
          /* Cookie: нативний запит Android передає заголовок як є (cookie з налаштувань
             і з cookie-jar); у WebView заголовок Cookie заборонений, тому там
             withCredentials — браузер сам додасть cookie сайту, якщо вони є. */
          var cookie = [options.cookie || '', options.jar ? options.jar.header(url) : ''].filter(Boolean).join('; ');
          if (cookie) headers.Cookie = cookie;
          var params = {
            dataType: 'text',
            headers: methods[i] === 'native' ? headers : {}
          };
          if (methods[i] !== 'native' && options.withCredentials) {
            params.withCredentials = true;
            params.xhrFields = { withCredentials: true };
          }
          net[methods[i]](target, function (text) {
            resolve(typeof text === 'string' ? text : JSON.stringify(text));
          }, function (a) {
            errors.push((methods[i] === 'native' ? 'застосунок' : 'WebView') + (a && a.status ? ' HTTP ' + a.status : ''));
            lastStatus = a && a.status || lastStatus;
            attempt(i + 1);
          }, options.body || false, params);
        }
        attempt(0);
      });
    }

    var clients = {};
    function client() {
      var host = hostFor('animeon', ANIMEON);
      if (!clients[host]) clients[host] = createClient({ host: host, fetchText: lampaFetchText });
      return clients[host];
    }

    /* Один клієнт на джерело + дзеркало + cookie: зміна в налаштуваннях створює новий. */
    var dleClients = {};
    function dleClient(source) {
      var host = hostFor(source.id, source.host);
      var cookie = String(setting('uas_cookie_' + source.id, '') || '').trim();
      var key = source.id + '|' + host + '|' + cookie;
      if (!dleClients[key]) {
        dleClients[key] = createDleClient(source, {
          host: host,
          fetchText: lampaFetchText,
          cookie: cookie,
          rewrite: rewritePlayer
        });
      }
      return dleClients[key];
    }

    function sourceById(id) {
      var i;
      for (i = 0; i < SOURCES.length; i++) if (SOURCES[i].id === id) return SOURCES[i];
      return SOURCES[0];
    }

    function addSettings() {
      if (!Lampa.SettingsApi || !Lampa.SettingsApi.addComponent) return;
      Lampa.SettingsApi.addComponent({
        component: SETTINGS_ID,
        name: 'Українські джерела',
        icon: ICON
      });
      var i;
      for (i = 0; i < SOURCES.length; i++) {
        (function (source) {
          Lampa.SettingsApi.addParam({
            component: SETTINGS_ID,
            param: {
              name: 'uas_src_' + source.id,
              type: 'trigger',
              'default': true
            },
            field: {
              name: source.name,
              description: source.dead ? source.descr + ' — зараз недоступно' : source.descr + '. Шукати на ' + source.host.replace(/^https?:\/\//, '')
            }
          });
        })(SOURCES[i]);
      }
      for (i = 0; i < SOURCES.length; i++) {
        if (!SOURCES[i].login) continue;
        (function (source) {
          Lampa.SettingsApi.addParam({
            component: SETTINGS_ID,
            param: {
              name: 'uas_cookie_' + source.id,
              type: 'input',
              values: '',
              'default': '',
              placeholder: 'dle_user_id=…; dle_password=…'
            },
            field: {
              name: 'Cookie входу ' + source.name,
              description: 'Без входу ' + source.name + ' поза Україною показує лише трейлер серій. Увійдіть на сайті в браузері й скопіюйте cookie dle_user_id і dle_password. Працює в застосунку Android (нативний запит)'
            }
          });
        })(SOURCES[i]);
      }
      for (i = 0; i < SOURCES.length; i++) {
        (function (source) {
          Lampa.SettingsApi.addParam({
            component: SETTINGS_ID,
            param: {
              name: 'uas_host_' + source.id,
              type: 'input',
              values: '',
              'default': '',
              placeholder: source.host
            },
            field: {
              name: 'Адреса ' + source.name,
              description: 'Дзеркало, якщо основна адреса не відкривається. За замовчуванням: ' + source.host
            }
          });
        })(SOURCES[i]);
      }
      Lampa.SettingsApi.addParam({
        component: SETTINGS_ID,
        param: {
          name: 'uas_host_ashdi',
          type: 'input',
          values: '',
          'default': '',
          placeholder: ASHDI
        },
        field: {
          name: 'Адреса Ashdi',
          description: 'Дзеркало плеєра Ashdi. За замовчуванням адреса з AnimeON, запас: ' + ASHDI
        }
      });
      Lampa.SettingsApi.addParam({
        component: SETTINGS_ID,
        param: {
          name: 'uas_host_moon',
          type: 'input',
          values: '',
          'default': '',
          placeholder: MOON
        },
        field: {
          name: 'Адреса Moon',
          description: 'Дзеркало плеєра Moon. За замовчуванням: ' + MOON
        }
      });
      Lampa.SettingsApi.addParam({
        component: SETTINGS_ID,
        param: {
          name: 'uas_host_fenix',
          type: 'input',
          values: '',
          'default': '',
          placeholder: FENIX
        },
        field: {
          name: 'Адреса Fenix',
          description: 'Дзеркало плеєра Fenix. За замовчуванням: ' + FENIX
        }
      });
      Lampa.SettingsApi.addParam({
        component: SETTINGS_ID,
        param: {
          name: 'uas_proxy',
          type: 'input',
          values: '',
          'default': '',
          placeholder: 'https://proxy.example/?url={url}'
        },
        field: {
          name: 'Проксі запитів',
          description: 'Порожньо — вбудований проксі на iOS і в браузері, на Android напряму. Свій проксі: адреса з {url}. Вимкнути проксі: off'
        }
      });
    }

    function rewritePlayer(url) {
      var kind = playerKind(url);
      var custom = '';
      if (kind === 'moon') custom = hostFor('moon', '');
      if (kind === 'fenix') custom = hostFor('fenix', '');
      if (kind === 'ashdi') custom = hostFor('ashdi', '');
      if (!custom) return url;
      return String(url).replace(/^https?:\/\/[^\/]+/i, custom);
    }

    function addButton(e) {
      try {
        if (!e || !e.object || !e.object.activity || !e.object.activity.render) return;
        var render = e.object.activity.render();
        if (!render || !render.find || render.find('.view--ua-sources').length) return;
        var btn = $jq('<div class="full-start__button selector view--ua-sources uas-btn"></div>');
        btn.append($jq(ICON));
        btn.append($jq('<span>Українські джерела</span>'));
        btn.on('hover:enter', function () {
          var movie = e.data && e.data.movie ? e.data.movie : {};
          Lampa.Activity.push({
            url: '',
            title: 'Українські джерела',
            component: 'ua_sources',
            movie: movie,
            page: 1
          });
        });
        var torrent = render.find('.view--torrent').first();
        var buttons = render.find('.full-start-new__buttons, .full-start__buttons').first();
        if (torrent.length) torrent.before(btn);
        else if (buttons.length) buttons.append(btn);
        else return;
        try {
          if (Lampa.Controller.enabled().name === 'full_start') Lampa.Controller.toggle('full_start');
        } catch (err) {}
      } catch (e2) {
        debug('кнопка', e2);
      }
    }

    function SourcesComponent(object) {
      var scroll = new Lampa.Scroll({ mask: true, over: true, step: 250 });
      var html = $jq('<div class="uas-online"></div>');
      var body = $jq('<div class="uas-online__body"></div>');
      var movie = object.movie || {};
      var self = this;
      var destroyed = false;
      var last = null;
      var stack = [];
      var queries = movieQueries(movie);
      var year = movieYear(movie);
      var title = movieTitle(movie);
      var serial = movieSerial(movie);
      var manual = false;
      var tmdbJob = null;

      function alive(fn) {
        return function (v) {
          if (!destroyed) fn(v);
        };
      }

      function failText(err) {
        var msg = err && err.message ? err.message : 'Невідома помилка';
        if (err && err.status === 0) return 'Немає з\'єднання з джерелом. На телевізорі в браузері інколи потрібен проксі в налаштуваннях.';
        return msg;
      }

      function paint(view) {
        body.empty();
        last = null;
        var head = $jq('<div class="uas-online__head"></div>');
        head.append($jq('<div class="uas-online__title"></div>').text(view.heading || 'Українські джерела'));
        if (view.sub) head.append($jq('<div class="uas-online__sub"></div>').text(view.sub));
        body.append(head);
        if (stack.length > 1) {
          var back = $jq('<div class="uas-online__back selector">Назад</div>');
          back.on('hover:enter', onBack);
          body.append(back);
          last = back[0];
        }
        if (view.chips && view.chips.length) {
          var chips = $jq('<div class="uas-online__chips"></div>');
          var c;
          for (c = 0; c < view.chips.length; c++) chips.append(view.chips[c]);
          body.append(chips);
        }
        if (view.loading) {
          body.append($jq('<div class="uas-online__empty"></div>').text(view.loading));
        } else if (view.error) {
          body.append($jq('<div class="uas-online__empty"></div>').text(view.error));
        } else if (view.grid) {
          var grid = $jq('<div class="uas-online__grid"></div>');
          var g;
          for (g = 0; g < view.grid.length; g++) grid.append(view.grid[g]);
          body.append(grid);
          if (!last) last = grid.find('.selector')[0] || null;
        } else if (view.rows) {
          var r;
          for (r = 0; r < view.rows.length; r++) body.append(view.rows[r]);
          if (!last) last = body.find('.uas-online__row')[0] || null;
        } else if (!view.loading) {
          body.append($jq('<div class="uas-online__empty"></div>').text(view.empty || 'Тут порожньо'));
        }
        if (self.activity && self.activity.loader) self.activity.loader(false);
        if (self.activity && self.activity.toggle) self.activity.toggle();
      }

      function row(name, meta, poster, onEnter) {
        var el = $jq('<div class="uas-online__row selector"></div>');
        if (poster) el.append($jq('<img class="uas-online__poster" alt="">').attr('src', poster));
        var text = $jq('<div></div>');
        text.append($jq('<div class="uas-online__name"></div>').text(name));
        if (meta) text.append($jq('<div class="uas-online__meta"></div>').text(meta));
        el.append(text);
        el.on('hover:enter', onEnter);
        return el;
      }

      function showSources() {
        var rows = [];
        var i;
        for (i = 0; i < SOURCES.length; i++) {
          (function (source) {
            var on = enabled(source.id);
            /* «Мертве» джерело оживає, якщо в налаштуваннях вказано дзеркало. */
            var dead = source.dead && !String(setting('uas_host_' + source.id, '') || '').trim();
            var meta = dead ? 'Недоступно' : (on ? source.descr : 'Вимкнено в налаштуваннях');
            rows.push(row(source.name, meta, '', function () {
              if (dead) {
                noty(source.name + ': сайт недоступний');
                stack.push({
                  id: 'dead',
                  paint: function () {
                    paint({
                      heading: source.name,
                      sub: 'Недоступно',
                      error: source.name + ' зараз не відповідає. Якщо знаєте робоче дзеркало, вкажіть його в налаштуваннях: Українські джерела → Адреса ' + source.name + '.'
                    });
                  }
                });
                stack[stack.length - 1].paint();
                return;
              }
              if (!on) {
                noty('Увімкніть ' + source.name + ' у налаштуваннях');
                return;
              }
              openResults(source);
            }));
          })(SOURCES[i]);
        }
        stack = [{
          id: 'sources',
          paint: function () {
            paint({
              heading: 'Українські джерела',
              sub: title ? title + (year ? ' · ' + year : '') : 'Оберіть джерело',
              rows: rows
            });
          }
        }];
        stack[0].paint();
      }

      function openResults(source) {
        var view = {
          id: 'results',
          paint: function () {
            paint({
              heading: source.name,
              sub: title ? 'Шукаю «' + (queries[0] || title) + '»' : 'Немає назви для пошуку',
              loading: queries.length ? 'Шукаю…' : '' ,
              error: queries.length ? '' : 'У картки немає назви. Відкрийте фільм з назвою.'
            });
          }
        };
        stack.push(view);
        view.paint();
        if (!queries.length) return;
        var isDle = source.engine === 'dle';
        var titlesJob = manual ? Promise.resolve(null) : (tmdbJob || (tmdbJob = tmdbTitles(movie).then(function (extra) {
          queries = mergeQueries(extra, queries);
          return extra;
        })));
        var job = titlesJob.then(function () {
          return isDle ? dleClient(source).searchAll(queries, { year: year, serial: manual ? undefined : serial, manual: manual }) : searchAll(client(), queries, year);
        });
        job.then(alive(function (list) {
          if (!list.length) {
            var tried = queries.slice(0, 4).join('», «');
            view.paint = function () {
              paint({
                heading: source.name,
                sub: queries[0] || title,
                error: 'Нічого не знайдено за запитами «' + (tried || title) + '»' + (source.anime ? '. ' + source.name + ' — це лише аніме.' : ''),
                chips: [searchChip(source)]
              });
            };
            view.paint();
            return;
          }
          view.paint = function () {
            var rows = [];
            var i;
            for (i = 0; i < list.length; i++) {
              (function (item) {
                var meta;
                if (isDle) {
                  meta = [item.original, item.year, TYPE_LABEL[item.type] || (source.anime ? 'аніме' : ''), item.season ? item.season + ' сезон' : '', item.soon ? 'анонс' : ''].filter(Boolean).join(' · ');
                } else {
                  meta = [item.original, item.year, item.type, item.status === 'anons' ? 'анонс' : ''].filter(Boolean).join(' · ');
                }
                rows.push(row(item.title, meta, item.poster, function () {
                  if (isDle) openDleTitle(source, item);
                  else openVoices(source, item);
                }));
              })(list[i]);
            }
            paint({
              heading: source.name,
              sub: 'Знайдено: ' + list.length,
              rows: rows,
              chips: [searchChip(source)]
            });
          };
          view.paint();
        }), alive(function (err) {
          view.paint = function () {
            paint({
              heading: source.name,
              error: failText(err),
              chips: [searchChip(source)]
            });
          };
          view.paint();
          noty(failText(err));
        }));
      }

      function searchChip(source) {
        var chip = $jq('<div class="uas-online__chip selector">Інший запит</div>');
        chip.on('hover:enter', function () {
          if (!Lampa.Input || !Lampa.Input.edit) return;
          Lampa.Input.edit({
            title: 'Пошук',
            value: queries[0] || title || '',
            free: true,
            nosave: true
          }, function (value) {
            var q = String(value || '').trim();
            if (q.length < 2) return;
            queries = [q];
            year = '';
            manual = true;
            stack.pop();
            openResults(source);
          });
        });
        return chip;
      }

      function bestListPlayer(players) {
        var list = players.slice().sort(function (a, b) {
          var d = (b.episodesCount || 0) - (a.episodesCount || 0);
          if (d) return d;
          return playerRank(a.name) - playerRank(b.name);
        });
        return list[0];
      }

      function voiceLabel(voice) {
        return voice.name + (voice.isSub ? ' · субтитри' : '');
      }

      function openVoices(source, item) {
        var view = {
          id: 'voices',
          paint: function () {
            paint({ heading: item.title, sub: 'Озвучки', loading: 'Завантажую озвучки…' });
          }
        };
        stack.push(view);
        view.paint();
        client().translations(item.id).then(alive(function (voices) {
          if (!voices.length) {
            view.paint = function () {
              paint({ heading: item.title, error: 'Озвучок не знайдено' });
            };
            view.paint();
            return;
          }
          view.paint = function () {
            var rows = [];
            var i;
            for (i = 0; i < voices.length; i++) {
              (function (voice) {
                var names = [];
                var p;
                var maxEp = 0;
                for (p = 0; p < voice.players.length; p++) {
                  names.push(voice.players[p].name);
                  if ((voice.players[p].episodesCount || 0) > maxEp) maxEp = voice.players[p].episodesCount;
                }
                var meta = names.join(', ');
                if (maxEp) meta += ' · ' + maxEp + ' сер.';
                rows.push(row(voiceLabel(voice), meta, item.poster, function () {
                  openEpisodes(source, item, voice, 0);
                }));
              })(voices[i]);
            }
            paint({
              heading: item.title,
              sub: [item.original, item.year].filter(Boolean).join(' · '),
              rows: rows
            });
          };
          view.paint();
        }), alive(function (err) {
          view.paint = function () {
            paint({ heading: item.title, error: failText(err) });
          };
          view.paint();
          noty(failText(err));
        }));
      }

      function openEpisodes(source, item, voice, skip) {
        var player = bestListPlayer(voice.players);
        var view = {
          id: 'episodes',
          paint: function () {
            paint({
              heading: voiceLabel(voice),
              sub: item.title,
              loading: 'Завантажую серії…'
            });
          }
        };
        stack.push(view);
        view.paint();
        client().episodes(item.id, player.id, voice.id, skip, 100).then(alive(function (page) {
          view.paint = function () {
            renderEpisodes(item, voice, player, page, skip);
          };
          view.paint();
        }), alive(function (err) {
          view.paint = function () {
            paint({ heading: voiceLabel(voice), error: failText(err) });
          };
          view.paint();
          noty(failText(err));
        }));
      }

      function renderEpisodes(item, voice, player, page, skip) {
        var chips = [];
        var total = page.total || page.episodes.length;
        var pages = Math.ceil(total / 100);
        var p;
        if (pages > 1) {
          for (p = 0; p < pages; p++) {
            (function (index) {
              var from = index * 100 + 1;
              var to = Math.min(total, (index + 1) * 100);
              var chip = $jq('<div class="uas-online__chip selector"></div>').text(from + '–' + to);
              if (index * 100 === skip) chip.addClass('uas-online__chip--on');
              chip.on('hover:enter', function () {
                if (index * 100 === skip) return;
                stack.pop();
                openEpisodes(sourceById('animeon'), item, voice, index * 100);
              });
              chips.push(chip);
            })(p);
          }
        }
        var cards = [];
        var i;
        for (i = 0; i < page.episodes.length; i++) {
          (function (ep, index) {
            var card = $jq('<div class="uas-online__ep selector"></div>');
            var thumb = $jq('<div class="uas-online__thumb"></div>');
            var poster = ep.poster || item.poster;
            if (poster) thumb.css('background-image', 'url("' + poster + '")');
            thumb.append($jq('<div class="uas-online__num"></div>').text(ep.episode || (skip + index + 1)));
            card.append(thumb);
            card.append($jq('<div class="uas-online__ep-title"></div>').text('Серія ' + (ep.episode || (skip + index + 1))));
            card.on('hover:enter', function () {
              playEpisode(item, voice, player, page.episodes, index);
            });
            cards.push(card);
          })(page.episodes[i], i);
        }
        paint({
          heading: voiceLabel(voice),
          sub: item.title + ' · ' + player.name + (total ? ' · ' + total + ' сер.' : ''),
          chips: chips,
          grid: cards,
          empty: 'Серій не знайдено'
        });
      }

      function findEpisodeId(page, number) {
        var i;
        var list = page && page.episodes ? page.episodes : [];
        for (i = 0; i < list.length; i++) if (Number(list[i].episode) === Number(number)) return list[i].id;
        return 0;
      }

      function episodeIdFor(item, voice, player, number, knownId) {
        if (knownId && player === voice._listPlayer) return Promise.resolve(knownId);
        var skip = Math.floor((Number(number) - 1) / 100) * 100;
        if (skip < 0) skip = 0;
        return client().episodes(item.id, player.id, voice.id, skip, 100).then(function (page) {
          return findEpisodeId(page, number);
        });
      }

      function playEpisode(item, voice, listPlayer, episodes, index) {
        voice._listPlayer = listPlayer;
        var current = episodes[index];
        if (!current) return;
        if (Lampa.Loading && Lampa.Loading.start) Lampa.Loading.start();
        var order = voice.players.slice().sort(function (a, b) {
          return playerRank(a.name) - playerRank(b.name);
        });
        var tried = {};
        function stopLoad() {
          if (Lampa.Loading && Lampa.Loading.stop) Lampa.Loading.stop();
        }
        function launch(stream) {
          stopLoad();
          var base = item.original || item.title;
          var playTitle = item.title + ' — Серія ' + current.episode + ' · ' + voice.name;
          var file = {
            title: playTitle,
            url: stream.url
          };
          if (stream.quality) file.quality = stream.quality;
          if (stream.subtitles && stream.subtitles.length) file.subtitles = stream.subtitles;
          if (stream.referer) file.headers = { Referer: stream.referer };
          if (stream.external) {
            noty('Прямий потік не знайдено, відкриваю сторінку плеєра');
          }
          try {
            var hash = Lampa.Utils && Lampa.Utils.hash ? Lampa.Utils.hash([1, '', current.episode, base].join('')) : '';
            if (hash && Lampa.Timeline && Lampa.Timeline.view) file.timeline = Lampa.Timeline.view(hash);
          } catch (e) {}
          var playlist = [];
          var i;
          for (i = 0; i < episodes.length; i++) {
            (function (ep, pos) {
              if (pos === index) {
                playlist.push(file);
                return;
              }
              var cell = { title: item.title + ' — Серія ' + ep.episode };
              cell.url = function (call) {
                resolveOne(ep, 0, null).then(function (next) {
                  cell.url = next.url;
                  if (next.subtitles) cell.subtitles = next.subtitles;
                  call();
                }, function (err) {
                  cell.url = '';
                  noty(failText(err));
                  call();
                });
              };
              playlist.push(cell);
            })(episodes[i], i);
          }
          try {
            Lampa.Player.play(file);
            if (Lampa.Player.playlist) Lampa.Player.playlist(playlist);
          } catch (e2) {
            noty('Не вдалося відкрити плеєр');
            debug(e2);
          }
        }
        function resolveOne(ep, playerIndex, lastExternal) {
          if (playerIndex >= order.length) {
            if (lastExternal) return Promise.resolve(lastExternal);
            return Promise.reject(error('Не вдалося отримати відео', 404));
          }
          var player = order[playerIndex];
          var known = player.id === listPlayer.id ? ep.id : 0;
          return episodeIdFor(item, voice, player, ep.episode, known).then(function (epId) {
            if (!epId) return resolveOne(ep, playerIndex + 1, lastExternal);
            return client().episodeLink(epId).then(function (link) {
              var videoUrl = rewritePlayer(link.videoUrl);
              return resolveVideo(videoUrl, {
                fetchText: lampaFetchText,
                selection: link.selection,
                referer: client().host + '/'
              });
            }).then(function (stream) {
              if (stream && stream.url && !stream.external) return stream;
              return resolveOne(ep, playerIndex + 1, stream && stream.url ? stream : lastExternal);
            }, function (err) {
              debug('плеєр', player.name, err && err.message);
              tried[player.name] = true;
              return resolveOne(ep, playerIndex + 1, lastExternal);
            });
          }, function () {
            return resolveOne(ep, playerIndex + 1, lastExternal);
          });
        }
        resolveOne(current, 0, null).then(alive(launch), alive(function (err) {
          stopLoad();
          noty(failText(err));
        }));
      }

      /* ---------- DLE-джерела: тайтл → сезони → озвучки → серії ---------- */

      function seasonLabel(season) {
        return season.season ? season.season + ' сезон' : 'Інші плеєри';
      }

      function openDleTitle(source, item) {
        var view = {
          id: 'dle-title',
          paint: function () {
            paint({ heading: item.title, sub: source.name, loading: 'Відкриваю сторінку…' });
          }
        };
        stack.push(view);
        view.paint();
        dleClient(source).title(item.url).then(alive(function (page) {
          if (!page.poster) page.poster = item.poster;
          if (!page.title) page.title = item.title;
          if (page.tree.length > 1) {
            view.paint = function () {
              var rows = [];
              var i;
              for (i = 0; i < page.tree.length; i++) {
                (function (season) {
                  var eps = 0;
                  var v;
                  for (v = 0; v < season.voices.length; v++) eps = Math.max(eps, season.voices[v].episodes.length);
                  rows.push(row(seasonLabel(season), season.voices.length + ' озв. · ' + eps + ' сер.', page.poster, function () {
                    openDleSeason(source, page, season);
                  }));
                })(page.tree[i]);
              }
              paint({
                heading: page.title,
                sub: [page.original, page.year, source.name].filter(Boolean).join(' · '),
                rows: rows
              });
            };
          } else {
            view.paint = function () {
              renderDleVoices(source, page, page.tree[0]);
            };
          }
          view.paint();
        }), alive(function (err) {
          view.paint = function () {
            paint({
              heading: item.title,
              sub: source.name,
              error: failText(err) + (err && err.geo && source.login ? ' Для UAFlix можна вказати cookie входу в налаштуваннях.' : '')
            });
          };
          view.paint();
          noty(failText(err));
        }));
      }

      function openDleSeason(source, page, season) {
        var view = {
          id: 'dle-season',
          paint: function () {
            renderDleVoices(source, page, season);
          }
        };
        stack.push(view);
        view.paint();
      }

      function renderDleVoices(source, page, season) {
        var rows = [];
        var i;
        for (i = 0; i < season.voices.length; i++) {
          (function (voice) {
            var film = voice.episodes.length === 1 && !voice.episodes[0].episode;
            var meta = voice.players.join(', ') + (film ? '' : ' · ' + voice.episodes.length + ' сер.');
            rows.push(row(voice.name, meta, page.poster, function () {
              if (film) playDle(source, page, season, voice, voice.episodes, 0);
              else openDleEpisodes(source, page, season, voice, 0);
            }));
          })(season.voices[i]);
        }
        paint({
          heading: page.title + (season.season ? ' · ' + season.season + ' сезон' : ''),
          sub: [page.original, page.year, source.name, page.serial ? 'Озвучки' : 'Озвучки й плеєри'].filter(Boolean).join(' · '),
          rows: rows,
          empty: 'Озвучок не знайдено'
        });
      }

      function openDleEpisodes(source, page, season, voice, offset) {
        var view = {
          id: 'dle-episodes',
          paint: function () {
            var total = voice.episodes.length;
            var chips = [];
            var pages = Math.ceil(total / 100);
            var p;
            if (pages > 1) {
              for (p = 0; p < pages; p++) {
                (function (index) {
                  var a = voice.episodes[index * 100];
                  var b = voice.episodes[Math.min(total, (index + 1) * 100) - 1];
                  var chip = $jq('<div class="uas-online__chip selector"></div>').text((a.episode || index * 100 + 1) + '–' + (b.episode || Math.min(total, (index + 1) * 100)));
                  if (index * 100 === offset) chip.addClass('uas-online__chip--on');
                  chip.on('hover:enter', function () {
                    if (index * 100 === offset) return;
                    offset = index * 100;
                    view.paint();
                  });
                  chips.push(chip);
                })(p);
              }
            }
            var cards = [];
            var list = voice.episodes.slice(offset, offset + 100);
            var i;
            for (i = 0; i < list.length; i++) {
              (function (ep, index) {
                var card = $jq('<div class="uas-online__ep selector"></div>');
                var thumb = $jq('<div class="uas-online__thumb"></div>');
                var poster = ep.poster || page.poster;
                if (poster) thumb.css('background-image', 'url("' + poster + '")');
                thumb.append($jq('<div class="uas-online__num"></div>').text(ep.episode || (index + 1)));
                card.append(thumb);
                card.append($jq('<div class="uas-online__ep-title"></div>').text(ep.title));
                card.on('hover:enter', function () {
                  playDle(source, page, season, voice, voice.episodes, index);
                });
                cards.push(card);
              })(list[i], offset + i);
            }
            paint({
              heading: voice.name,
              sub: page.title + (season.season ? ' · ' + season.season + ' сезон' : '') + ' · ' + total + ' сер.',
              chips: chips,
              grid: cards,
              empty: 'Серій не знайдено'
            });
          }
        };
        stack.push(view);
        view.paint();
      }

      function timelineHash(page, season, ep) {
        var base = movie.original_title || movie.original_name || page.original || page.title;
        try {
          if (!Lampa.Utils || !Lampa.Utils.hash) return '';
          if (ep.episode) return Lampa.Utils.hash([season.season || 1, (season.season || 1) > 10 ? ':' : '', ep.episode, base].join(''));
          return Lampa.Utils.hash(base);
        } catch (e) {
          return '';
        }
      }

      function streamToFile(stream, name) {
        var file = { title: name, url: stream.url };
        if (stream.quality) file.quality = stream.quality;
        if (stream.subtitles && stream.subtitles.length) file.subtitles = stream.subtitles;
        if (stream.referer) file.headers = { Referer: stream.referer };
        return file;
      }

      function playDle(source, page, season, voice, episodes, index) {
        var current = episodes[index];
        if (!current) return;
        var c = dleClient(source);
        if (Lampa.Loading && Lampa.Loading.start) Lampa.Loading.start();
        function stopLoad() {
          if (Lampa.Loading && Lampa.Loading.stop) Lampa.Loading.stop();
        }
        function nameOf(ep) {
          return page.title + (season.season ? ' · S' + season.season : '') + (ep.episode ? ' — Серія ' + ep.episode : '') + ' · ' + voice.name;
        }
        c.play(current, page.url).then(alive(function (stream) {
          stopLoad();
          if (stream.external) noty('Прямий потік не знайдено, відкриваю сторінку плеєра');
          var file = streamToFile(stream, nameOf(current));
          var hash = timelineHash(page, season, current);
          try {
            if (hash && Lampa.Timeline && Lampa.Timeline.view) file.timeline = Lampa.Timeline.view(hash);
          } catch (e) {}
          var playlist = [];
          var i;
          if (episodes.length > 1) {
            for (i = 0; i < episodes.length; i++) {
              (function (ep, pos) {
                if (pos === index) {
                  playlist.push(file);
                  return;
                }
                var cell = { title: nameOf(ep) };
                cell.url = function (call) {
                  c.play(ep, page.url).then(function (next) {
                    var f = streamToFile(next, cell.title);
                    cell.url = f.url;
                    if (f.quality) cell.quality = f.quality;
                    if (f.subtitles) cell.subtitles = f.subtitles;
                    if (f.headers) cell.headers = f.headers;
                    call();
                  }, function (err) {
                    cell.url = '';
                    noty(failText(err));
                    call();
                  });
                };
                playlist.push(cell);
              })(episodes[i], i);
            }
          }
          try {
            Lampa.Player.play(file);
            if (playlist.length && Lampa.Player.playlist) Lampa.Player.playlist(playlist);
          } catch (e2) {
            noty('Не вдалося відкрити плеєр');
            debug(e2);
          }
        }), alive(function (err) {
          stopLoad();
          noty(failText(err));
        }));
      }

      function onBack() {
        if (stack.length > 1) {
          stack.pop();
          stack[stack.length - 1].paint();
          return;
        }
        Lampa.Activity.backward();
      }

      this.create = function () {
        scroll.minus();
        scroll.append(body);
        html.append(scroll.render());
        scroll.onWheel = function (step) {
          if (typeof Navigator !== 'undefined' && Navigator.move) Navigator.move(step > 0 ? 'down' : 'up');
        };
        if (this.activity && this.activity.loader) this.activity.loader(true);
        showSources();
      };

      this.start = function () {
        Lampa.Controller.add('content', {
          toggle: function () {
            Lampa.Controller.collectionSet(scroll.render());
            Lampa.Controller.collectionFocus(last || false, scroll.render());
          },
          up: function () {
            if (typeof Navigator !== 'undefined' && Navigator.canmove('up')) Navigator.move('up');
            else Lampa.Controller.toggle('head');
          },
          down: function () {
            if (typeof Navigator !== 'undefined' && Navigator.canmove('down')) Navigator.move('down');
          },
          left: function () {
            if (typeof Navigator !== 'undefined' && Navigator.canmove('left')) Navigator.move('left');
            else Lampa.Controller.toggle('menu');
          },
          right: function () {
            if (typeof Navigator !== 'undefined' && Navigator.canmove('right')) Navigator.move('right');
          },
          back: onBack
        });
        Lampa.Controller.toggle('content');
      };

      this.pause = function () {};
      this.stop = function () {};
      this.render = function () {
        return html;
      };
      this.destroy = function () {
        destroyed = true;
        try { scroll.destroy(); } catch (e) {}
        html.remove();
      };
    }

    function boot() {
      if (root.Lampa.ua_sources_started) return;
      root.Lampa.ua_sources_started = true;
      if (!$jq('#uas-style').length) $jq('body').append($jq(CSS));
      Lampa.Component.add('ua_sources', SourcesComponent);
      addSettings();
      Lampa.Listener.follow('full', function (e) {
        if (e.type === 'complite') addButton(e);
      });
      debug('старт', VERSION);
    }

    if (root.appready) boot();
    else Lampa.Listener.follow('app', function (e) {
      if (e.type === 'ready') boot();
    });
  }

  install();
})(typeof window !== 'undefined' ? window : typeof global !== 'undefined' ? global : this);
