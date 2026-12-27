/* Перевірка аддона Stremio: маніфест → /stream для One Piece 1×1 і «Гаррі Поттера» →
   /play дає 302 на робочий плейлист (#EXTM3U); каталог AnimeON: кожен рядок ≥ 10 позицій
   з постером, skip дає іншу сторінку, пошук «Ван Піс»/«Naruto», картка із серіями,
   потік першої серії з картки → 302 → #EXTM3U.
   Node ≥ 20, без npm. Запуск:
     node stremio/test.js                               — локальний сервер, сайти напряму
     node -r ./scripts/via-proxy.js stremio/test.js     — сайти через проксі (як з iOS)
     UA_STREMIO_URL=https://ua-stremio.treamz.me node stremio/test.js — розгорнутий аддон
   Код виходу 1, якщо маніфест зламаний або немає жодного робочого потоку AnimeON/DLE. */
'use strict';

var http = require('http');
var https = require('https');
var path = require('path');

var ONE_PIECE = 'tt0388629';
var HARRY_POTTER = 'tt0241527';
var failed = 0;

/* soft — збій окремого потоку (наприклад, гео-блок сайту): показуємо WARN, але не валимо тест. */
function report(name, ok, extra, soft) {
  console.log((ok ? 'PASS  ' : soft ? 'WARN  ' : 'FAIL  ') + name + (extra ? '  ' + extra : ''));
  if (!ok && !soft) failed++;
}

/* Запити до аддона — через http/https із stdlib, бо via-proxy підміняє глобальний fetch. */
function get(url) {
  return new Promise(function (resolve, reject) {
    var lib = url.indexOf('https:') === 0 ? https : http;
    var req = lib.get(url, { headers: { 'User-Agent': 'ua-stremio-test' } }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () {
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') });
      });
    });
    req.setTimeout(60000, function () { req.destroy(new Error('таймаут')); });
    req.on('error', reject);
  });
}

function playlistHead(url) {
  /* Плейлист — глобальним fetch (з via-proxy піде через проксі). */
  return fetch(url, { headers: { 'User-Agent': 'ExoPlayer' }, signal: AbortSignal.timeout(30000) }).then(function (r) {
    return r.text().then(function (t) { return r.status + ' ' + t.split('\n')[0].trim(); });
  });
}

function streams(base, type, id) {
  var started = Date.now();
  return get(base + '/stream/' + type + '/' + id + '.json').then(function (r) {
    var ms = Date.now() - started;
    var list = [];
    try { list = JSON.parse(r.body).streams || []; } catch (e) {}
    return { list: list, ms: ms, status: r.status };
  });
}

function checkTitle(base, label, type, id, needAnimeon) {
  /* Перший запит обмежений ~8 с (що встигли), другий бере кеш — повний список. */
  return streams(base, type, id).then(function (first) {
    return streams(base, type, id).then(function (second) {
      var list = second.list.length >= first.list.length ? second.list : first.list;
      var bySource = {};
      list.forEach(function (s) {
        var src = s.name.split(' · ')[0];
        (bySource[src] = bySource[src] || []).push(s);
      });
      report(label + ': /stream', list.length > 0, 'перший ' + first.list.length + ' за ' + first.ms + ' мс, другий ' + second.list.length + ' за ' + second.ms + ' мс; джерела: ' + Object.keys(bySource).map(function (k) { return k + ' ' + bySource[k].length; }).join(', '));
      var okAnimeon = false;
      var okDle = false;
      var sources = Object.keys(bySource);
      function next(i) {
        if (i >= sources.length) return Promise.resolve();
        var src = sources[i];
        /* По одному потоку на кожен плеєр джерела. */
        var seen = {};
        var picks = bySource[src].filter(function (s) {
          var p = s.name.split(' · ').slice(-1)[0];
          if (seen[p]) return false;
          seen[p] = 1;
          return true;
        });
        function one(j) {
          if (j >= picks.length) return Promise.resolve();
          var s = picks[j];
          var t = Date.now();
          return get(s.url).then(function (r) {
            var loc = r.headers.location || '';
            if (r.status !== 302 || !loc) {
              report(label + ': /play ' + s.name, false, 'HTTP ' + r.status + ' ' + r.body.slice(0, 120), true);
              return;
            }
            return playlistHead(loc).then(function (headLine) {
              var ok = /#EXTM3U/.test(headLine);
              if (ok && src === 'AnimeON') okAnimeon = true;
              if (ok && src !== 'AnimeON') okDle = true;
              report(label + ': /play ' + s.name, ok, (Date.now() - t) + ' мс → ' + loc.split('?')[0].slice(0, 80) + (/lampa-ua-proxy/.test(loc) ? ' (HLS-проксі)' : '') + ' → ' + headLine.slice(0, 40), true);
            }, function (e) {
              report(label + ': /play ' + s.name, false, 'плейлист: ' + e.message, true);
            });
          }, function (e) {
            report(label + ': /play ' + s.name, false, e.message, true);
          }).then(function () { return one(j + 1); });
        }
        return one(0).then(function () { return next(i + 1); });
      }
      return next(0).then(function () {
        if (needAnimeon) report(label + ': робочий потік AnimeON', okAnimeon);
        report(label + ': робочий потік DLE', okDle);
      });
    });
  });
}

function json(r) {
  try {
    return JSON.parse(r.body);
  } catch (e) {
    return {};
  }
}

function resource(m, name) {
  var hit = null;
  (m.resources || []).forEach(function (r) {
    if (!hit && (r === name || (r && r.name === name))) hit = r;
  });
  return hit;
}

/* Каталог AnimeON: рядки → skip → пошук → картка → потік першої серії. */
function checkCatalogs(base, m) {
  var cats = m.catalogs || [];
  var rows = cats.filter(function (c) { return !c.extraRequired; });
  var meta = resource(m, 'meta');
  report('маніфест: каталоги AnimeON', rows.length >= 4 && !!resource(m, 'catalog') && !!meta && meta.idPrefixes.indexOf('animeon:') >= 0,
    cats.map(function (c) { return c.type + '/' + c.id; }).join(', '));
  var firstSeries = null;
  function row(i) {
    if (i >= rows.length) return Promise.resolve();
    var c = rows[i];
    var url = base + '/catalog/' + c.type + '/' + c.id;
    return get(url + '.json').then(function (r) {
      var a = json(r).metas || [];
      var withPoster = a.filter(function (x) { return x.poster && x.name && /^animeon:\d+$/.test(x.id); }).length;
      report('каталог ' + c.name, a.length >= 10 && withPoster === a.length, a.length + ' позицій, з постером ' + withPoster + '; перші: ' + a.slice(0, 3).map(function (x) { return x.name; }).join(' | '));
      if (!firstSeries && c.type === 'series' && a[0]) firstSeries = a[0];
      if (!a.length) return;
      return get(url + '/skip=' + a.length + '.json').then(function (r2) {
        var b = json(r2).metas || [];
        var same = b.filter(function (x) { return a.some(function (y) { return y.id === x.id; }); }).length;
        report('каталог ' + c.name + ': skip=' + a.length, b.length > 0 && same < b.length, b.length + ' позицій, повторів ' + same);
      });
    }).then(function () { return row(i + 1); });
  }
  function search(q, type, id, want) {
    return get(base + '/catalog/' + type + '/' + id + '/search=' + encodeURIComponent(q) + '.json').then(function (r) {
      var a = json(r).metas || [];
      var ok = a.some(function (x) { return want.test(x.name); });
      report('пошук «' + q + '» (' + type + ')', ok, a.length + ' рез.: ' + a.slice(0, 3).map(function (x) { return x.name; }).join(' | '));
    });
  }
  return row(0).then(function () {
    return search('Ван Піс', 'series', 'animeon-search', /Ван Піс/);
  }).then(function () {
    return search('Naruto', 'series', 'animeon-search', /Наруто/);
  }).then(function () {
    return search('Naruto', 'movie', 'animeon-search-movie', /Наруто/);
  }).then(function () {
    /* Картка: One Piece (animeon:23) і перша позиція з рядка серіалів. */
    var ids = ['animeon:23'];
    if (firstSeries && ids.indexOf(firstSeries.id) < 0) ids.push(firstSeries.id);
    function card(k) {
      if (k >= ids.length) return Promise.resolve();
      return get(base + '/meta/series/' + ids[k] + '.json').then(function (r) {
        var x = json(r).meta || {};
        var v = x.videos || [];
        report('картка ' + ids[k], !!x.name && !!x.poster && v.length > 0 && v[0].id === ids[k] + ':1',
          (x.name || '?') + ' · ' + (x.releaseInfo || '') + ' · жанри: ' + (x.genres || []).join(', ') + ' · серій ' + v.length + (x.imdb_id ? ' · ' + x.imdb_id : '') + (v[0] ? ' · 1: ' + v[0].title : ''));
        if (!v.length) return;
        return streams(base, 'series', v[0].id).then(function (s) {
          report('картка ' + ids[k] + ': /stream серії 1', s.list.length > 0, s.list.length + ' потоків за ' + s.ms + ' мс: ' + s.list.slice(0, 3).map(function (z) { return z.name; }).join(' | '));
          return playFirst('картка ' + ids[k], s.list);
        });
      }).then(function () { return card(k + 1); });
    }
    return card(0);
  }).then(function () {
    return get(base + '/meta/movie/animeon:285.json').then(function (r) {
      var x = json(r).meta || {};
      report('картка фільму animeon:285', x.type === 'movie' && x.behaviorHints && x.behaviorHints.defaultVideoId === 'animeon:285', (x.name || '?') + ' · ' + (x.releaseInfo || ''));
      return streams(base, 'movie', 'animeon:285').then(function (s) {
        return playFirst('фільм animeon:285', s.list);
      });
    });
  });
}

/* Перший потік, що дає 302 → #EXTM3U (до трьох спроб). */
function playFirst(label, list) {
  var tries = list.slice(0, 3);
  function one(i) {
    if (i >= tries.length) {
      report(label + ': /play → #EXTM3U', false, 'жодного робочого з ' + tries.length);
      return Promise.resolve();
    }
    var s = tries[i];
    return get(s.url).then(function (r) {
      var loc = r.headers.location || '';
      if (r.status !== 302 || !loc) return one(i + 1);
      return playlistHead(loc).then(function (head) {
        if (!/#EXTM3U/.test(head)) return one(i + 1);
        report(label + ': /play → #EXTM3U', true, s.name + ' → ' + loc.split('?')[0].slice(0, 70) + (/lampa-ua-proxy/.test(loc) ? ' (HLS-проксі)' : ''));
      }, function () { return one(i + 1); });
    }, function () { return one(i + 1); });
  }
  return one(0);
}

function run(base) {
  var mainManifest = {};
  return get(base + '/manifest.json').then(function (r) {
    var m = json(r);
    mainManifest = m;
    var st = resource(m, 'stream');
    var prefixes = st && st.idPrefixes || m.idPrefixes || [];
    var ok = r.status === 200 && m.id === 'ua.treamz.sources' && !!st && prefixes.indexOf('tt') >= 0 && prefixes.indexOf('animeon:') >= 0 && m.behaviorHints && m.behaviorHints.configurable;
    report('маніфест', ok, m.name + ' ' + m.version + ' · ' + (m.types || []).join('/'));
    return get(base + '/animeon,kinotron,no-top,no-search/manifest.json');
  }).then(function (r) {
    var m = {};
    try { m = JSON.parse(r.body); } catch (e) {}
    var ids = (m.catalogs || []).map(function (c) { return c.id; });
    report('маніфест з конфігом', r.status === 200 && /AnimeON, Kinotron\)/.test(m.description || '') && ids.indexOf('animeon-top') < 0 && ids.indexOf('animeon-search') < 0 && ids.indexOf('animeon-new') >= 0,
      (m.description || '').slice(0, 60) + '… каталоги: ' + ids.join(', '));
    return get(base + '/configure');
  }).then(function (r) {
    report('сторінка /configure', r.status === 200 && /type="checkbox"/.test(r.body) && /class="cat"/.test(r.body));
    return checkCatalogs(base, mainManifest);
  }).then(function () {
    return checkTitle(base, 'One Piece 1×1', 'series', ONE_PIECE + ':1:1', true);
  }).then(function () {
    return checkTitle(base, 'Гаррі Поттер', 'movie', HARRY_POTTER, false);
  });
}

var remote = String(process.env.UA_STREMIO_URL || '').replace(/\/+$/, '');
var server = null;
var start = remote ? Promise.resolve(remote) : new Promise(function (resolve) {
  server = require(path.join(__dirname, 'server.js')).createServer();
  server.listen(0, '127.0.0.1', function () {
    resolve('http://127.0.0.1:' + server.address().port);
  });
});

start.then(function (base) {
  console.log('Аддон: ' + base);
  return run(base);
}).then(function () {
  console.log(failed ? 'RESULT FAIL ' + failed : 'RESULT PASS');
}, function (e) {
  report('тест', false, e && e.message);
  console.log('RESULT FAIL');
}).then(function () {
  if (server) server.close();
  process.exit(failed ? 1 : 0);
});
