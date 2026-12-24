/* Ланцюжок AnimeON: пошук → озвучки → серії → посилання → резолв потоку.
   Node 18+, без npm. Запуск: node scripts/test-animeon.js */
var path = require('path');
var ua = require(path.join(__dirname, '..', 'online.js'));

var failed = 0;
var down = 0;

function isDown(err) {
  var status = err && err.status;
  var msg = String(err && err.message || err || '');
  if (status === 0 || status === 408 || status >= 500) return true;
  return /з'єднання|вичерпано|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|fetch/i.test(msg);
}

function report(name, ok, extra, err) {
  if (ok) {
    console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
    return;
  }
  if (err && isDown(err)) {
    down++;
    console.log('FAIL  ' + name + '  сервіс недоступний: ' + (err.message || err));
    return;
  }
  failed++;
  console.log('FAIL  ' + name + '  ' + (err && err.message || extra || 'неочікувана відповідь'));
}

function pick(list) {
  var i;
  for (i = 0; i < list.length; i++) {
    if (list[i].score >= 80 && list[i].status !== 'anons') return list[i];
  }
  return list[0];
}

function run() {
  var client = ua.createClient({ fetchText: ua.fetchText });
  var chosen = null;
  var voice = null;
  var player = null;
  var episode = null;
  var link = null;

  return client.search('Ван Піс').then(function (list) {
    var ranked = ua.rankResults(list, ['Ван Піс', 'One Piece'], '1999');
    if (!ranked.length) throw new Error('порожній пошук');
    chosen = pick(ranked);
    var ok = ranked.length > 0 && /ван піс/i.test(chosen.title || '') && chosen.status !== 'anons';
    report('пошук', ok, 'знайдено ' + ranked.length + ', обрано ' + chosen.id + ' ' + chosen.title + ' ' + chosen.year, ok ? null : new Error('не обрано оригінальний серіал'));
    if (!ok) throw new Error('stop');
    return client.translations(chosen.id);
  }).then(function (voices) {
    if (!voices || !voices.length) throw new Error('немає озвучок');
    voice = voices[0];
    var i;
    for (i = 0; i < voices.length; i++) {
      var names = voices[i].players.map(function (p) { return p.name; }).join(',');
      if (names.indexOf('Ashdi') >= 0) {
        voice = voices[i];
        break;
      }
    }
    player = voice.players.slice().sort(function (a, b) {
      return (b.episodesCount || 0) - (a.episodesCount || 0);
    })[0];
    report('переклади', !!player, voices.length + ' озвучок, перша з потоком: ' + voice.name + ' / ' + player.name + ' (' + player.episodesCount + ')');
    return client.episodes(chosen.id, player.id, voice.id, 0, 3);
  }).then(function (page) {
    episode = page.episodes && page.episodes[0];
    var ok = !!(episode && episode.id && page.total > 0);
    report('серії', ok, ok ? 'total ' + page.total + ', ep ' + episode.episode + ' id ' + episode.id : 'порожній список');
    if (!ok) throw new Error('stop');
    return client.episodeLink(episode.id);
  }).then(function (got) {
    link = got;
    var ok = !!(got && got.videoUrl && got.videoUrl.indexOf('http') === 0);
    report('посилання', ok, ok ? got.videoUrl.split('?')[0] : 'немає videoUrl');
    if (!ok) throw new Error('stop');
    return ua.resolveVideo(got.videoUrl, { fetchText: ua.fetchText, selection: got.selection });
  }).then(function (stream) {
    var url = stream && stream.url || '';
    var direct = /\.m3u8(\?|$)/i.test(url);
    var ok = !!url && (direct || stream.external);
    var extra = (stream.player || '?') + (direct ? ' m3u8' : stream.external ? ' iframe-fallback' : ' url') + ' ' + url.split('?')[0].slice(0, 120);
    report('резолв', ok, extra, ok ? null : new Error('потік не розпізнано'));
    if (direct) {
      return ua.fetchText(url, { referer: stream.referer || ua.SOURCES[0].host + '/', accept: '*/*' }).then(function (body) {
        var playlist = body.indexOf('#EXTM3U') === 0;
        report('плейлист', playlist, playlist ? body.length + ' байт' : 'не m3u8');
      }, function (err) {
        report('плейлист', false, '', err);
      });
    }
    report('плейлист', false, 'немає прямого m3u8, крок пропущено як fallback', stream && stream.external ? null : new Error('немає m3u8'));
  });
}

run().then(function () {
  console.log(failed ? 'RESULT FAIL ' + failed : down ? 'RESULT SERVICE_UNAVAILABLE ' + down : 'RESULT PASS');
  process.exit(failed ? 1 : 0);
}, function (err) {
  if (String(err && err.message) !== 'stop') report('ланцюжок', false, '', err);
  console.log(failed ? 'RESULT FAIL ' + failed : down && !failed ? 'RESULT SERVICE_UNAVAILABLE ' + down : 'RESULT FAIL');
  process.exit(failed || !down ? 1 : 0);
});
