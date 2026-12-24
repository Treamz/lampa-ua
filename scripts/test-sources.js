/* Ланцюжок для DLE-джерел: пошук («Ван Піс», «Гаррі Поттер») → вибір за карткою →
   сторінка → сезони/озвучки/серії → резолв плеєра → перевірка #EXTM3U.
   Node 18+, без npm. Запуск:
     node scripts/test-sources.js              — усі вісім джерел
     node scripts/test-sources.js uafilm anitube — лише вказані
   Cookie: кожне джерело має власний cookie-jar (PHPSESSID тощо зберігаються між
   запитами). Cookie входу можна передати змінною середовища, наприклад
     UAS_COOKIE_UAFLIX='dle_user_id=…; dle_password=…' node scripts/test-sources.js uaflix
   Статуси: PASS, FAIL (помилка розбору), SERVICE_UNAVAILABLE (сайт не відповідає з
   цієї мережі або показує плеєр лише з українського IP). Код виходу 1 лише при FAIL. */
var path = require('path');
var ua = require(path.join(__dirname, '..', 'online.js'));

var HP = { title: 'Гаррі Поттер і філософський камінь', original_title: 'Harry Potter and the Philosopher\'s Stone', release_date: '2001-11-16' };
var OP = { name: 'Ван Піс', original_name: 'One Piece', first_air_date: '1999-10-20' };
var CARDS = {
  uakino: HP,
  uaserials: HP,
  uaflix: { title: 'Ван Піс: Лист від шанувальниці', original_title: 'One Piece Fan Letter', release_date: '2024-10-20' },
  eneyida: HP,
  uafilm: HP,
  kinotron: HP,
  anitube: OP,
  animeua: OP
};
var IDS = ['uakino', 'uaserials', 'uaflix', 'eneyida', 'uafilm', 'kinotron', 'anitube', 'animeua'];

function isDown(err) {
  var status = err && err.status;
  var msg = String(err && err.message || err || '');
  if (err && err.geo) return true;
  if (status === 0 || status === 403 || status === 408 || status === 451 || status >= 500) return true;
  return /з'єднання|вичерпано|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|fetch failed/i.test(msg);
}

function short(u) {
  return String(u || '').split('?')[0].slice(0, 110);
}

function runSource(id) {
  var source = ua.sourceConfig(id);
  var envCookie = process.env['UAS_COOKIE_' + id.toUpperCase()] || '';
  var jar = ua.createCookieJar();
  var client = ua.createDleClient(source, { jar: jar, cookie: envCookie });
  var lines = [];
  var state = { status: 'PASS', reason: '' };
  function log(kind, name, extra) {
    lines.push((kind + '      ').slice(0, 6) + name + (extra ? '  ' + extra : ''));
  }
  function fail(name, err, extraText) {
    if (err && isDown(err)) {
      log('DOWN', name, 'сервіс недоступний: ' + (err.message || err));
      if (state.status === 'PASS') state = { status: 'SERVICE_UNAVAILABLE', reason: err.message || String(err) };
    } else {
      log('FAIL', name, (err && err.message) || extraText || 'неочікувана відповідь');
      state = { status: 'FAIL', reason: (err && err.message) || extraText || '' };
    }
  }
  var movie = CARDS[id];
  var serial = ua.movieSerial(movie);
  var chosen = null;
  var page = null;

  function manual(q) {
    return client.searchAll([q], { manual: true }).then(function (list) {
      var top = list[0];
      log('PASS', 'пошук «' + q + '»', list.length + ' рез.' + (top ? '; перший: ' + top.title + (top.year ? ' (' + top.year + ')' : '') + ' [' + top.score + ']' : '; для цього сайту порожньо'));
      return list;
    });
  }

  return manual('Ван Піс').then(function () {
    return manual('Гаррі Поттер');
  }).then(function () {
    return client.searchAll(ua.movieQueries(movie), { year: ua.movieYear(movie), serial: serial });
  }).then(function (list) {
    chosen = list[0];
    var ok = !!(chosen && chosen.score >= 100);
    if (!ok) {
      fail('вибір за карткою', null, 'немає точного збігу для «' + (movie.title || movie.name) + '»' + (chosen ? ', перший: ' + chosen.title : ''));
      throw new Error('stop');
    }
    log('PASS', 'вибір за карткою', chosen.title + ' · ' + (chosen.year || '?') + ' · ' + (chosen.type || 'тип ?') + ' · постер ' + (chosen.poster ? 'є' : 'немає') + ' · ' + short(chosen.url));
    return client.title(chosen.url);
  }).then(function (p) {
    page = p;
    var seasons = p.tree.length;
    var voices = 0;
    var eps = 0;
    p.tree.forEach(function (s) {
      voices += s.voices.length;
      s.voices.forEach(function (v) { eps += v.episodes.length; });
    });
    var first = p.tree[0].voices[0];
    log('PASS', 'сторінка', (p.serial ? 'серіал' : 'фільм') + ' · сезонів ' + seasons + ' · озвучок ' + voices + ' · серій/варіантів ' + eps + ' · перша озвучка: ' + first.name + ' (' + first.players.join(', ') + ')');
    var voice = null;
    var season = p.tree[0];
    p.tree.forEach(function (s) {
      s.voices.forEach(function (v) {
        if (!voice && v.players.indexOf('Ashdi') >= 0) {
          voice = v;
          season = s;
        }
      });
    });
    voice = voice || first;
    var ep = voice.episodes[0];
    log('PASS', 'серія', (season.season ? season.season + ' сезон · ' : '') + voice.name + ' · ' + ep.title + ' · джерел ' + ep.sources.length);
    return client.play(ep, page.url);
  }).then(function (stream) {
    var url = stream && stream.url || '';
    var direct = !stream.external && /\.(m3u8|mp4)(\?|$|:)/i.test(url.split('#')[0]) || (!stream.external && /m3u8/i.test(url));
    if (!direct) {
      log('PASS', 'резолв', 'iframe-запас ' + (stream.player || '') + ' ' + short(url) + (stream.reason ? ' (' + stream.reason + ')' : ''));
      if (state.status === 'PASS') state = { status: 'SERVICE_UNAVAILABLE', reason: 'лише iframe: ' + (stream.reason || '') };
      return;
    }
    log('PASS', 'резолв', (stream.player || '?') + ' ' + short(url) + (stream.quality ? ' · якості: ' + Object.keys(stream.quality).join('/') : ''));
    return ua.fetchText(url, { referer: stream.referer || source.host + '/', accept: '*/*' }).then(function (body) {
      var ok = body.indexOf('#EXTM3U') === 0;
      if (ok) log('PASS', 'плейлист', '#EXTM3U, ' + body.length + ' байт');
      else if (/\.mp4/i.test(url)) log('PASS', 'плейлист', 'mp4, ' + body.length + ' байт');
      else fail('плейлист', null, 'відповідь не m3u8');
    }, function (err) {
      fail('плейлист', err);
    });
  }).then(null, function (err) {
    if (String(err && err.message) !== 'stop') fail(chosen ? (page ? 'резолв' : 'сторінка') : 'пошук', err);
  }).then(function () {
    var cookies = jar.header(client.host());
    log('INFO', 'cookie-jar', cookies ? cookies.replace(/=([^;]{6})[^;]*/g, '=$1…') : 'сайт не ставив cookie');
    return { id: id, name: source.name, host: client.host(), lines: lines, status: state.status, reason: state.reason };
  });
}

var only = process.argv.slice(2).filter(function (a) { return IDS.indexOf(a) >= 0; });
var list = only.length ? only : IDS;

Promise.all(list.map(runSource)).then(function (results) {
  var fails = 0;
  var down = 0;
  results.forEach(function (r) {
    console.log('\n=== ' + r.name + ' (' + r.host + ')');
    r.lines.forEach(function (l) { console.log(l); });
    console.log('ДЖЕРЕЛО ' + r.status + (r.reason && r.status !== 'PASS' ? '  ' + r.reason : ''));
    if (r.status === 'FAIL') fails++;
    if (r.status === 'SERVICE_UNAVAILABLE') down++;
  });
  console.log('\nПІДСУМОК');
  results.forEach(function (r) {
    console.log('  ' + (r.name + '            ').slice(0, 12) + r.status);
  });
  console.log(fails ? 'RESULT FAIL ' + fails : down ? 'RESULT SERVICE_UNAVAILABLE ' + down + ' (решта PASS)' : 'RESULT PASS');
  process.exit(fails ? 1 : 0);
});
