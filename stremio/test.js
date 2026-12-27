/* Перевірка аддона Stremio: маніфест → /stream для One Piece 1×1 і «Гаррі Поттера» →
   /play дає 302 на робочий плейлист (#EXTM3U).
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

function run(base) {
  return get(base + '/manifest.json').then(function (r) {
    var m = {};
    try { m = JSON.parse(r.body); } catch (e) {}
    var ok = r.status === 200 && m.id === 'ua.treamz.sources' && m.resources.indexOf('stream') >= 0 && m.idPrefixes.indexOf('tt') >= 0 && m.behaviorHints && m.behaviorHints.configurable;
    report('маніфест', ok, m.name + ' ' + m.version + ' · ' + (m.types || []).join('/'));
    return get(base + '/animeon,kinotron/manifest.json');
  }).then(function (r) {
    var m = {};
    try { m = JSON.parse(r.body); } catch (e) {}
    report('маніфест з конфігом', r.status === 200 && /AnimeON, Kinotron\)/.test(m.description || ''), (m.description || '').slice(0, 90));
    return get(base + '/configure');
  }).then(function (r) {
    report('сторінка /configure', r.status === 200 && /type="checkbox"/.test(r.body));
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
