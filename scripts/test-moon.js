/* Резолвер Moon: inflate + розшифровка живої сторінки iframe.
   Node 18+, без npm. Запуск: node scripts/test-moon.js */
var path = require('path');
var zlib = require('zlib');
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
  console.log('FAIL  ' + name + '  ' + (err && err.message || extra || 'помилка'));
}

function findMoon(voices) {
  var i;
  var j;
  for (i = 0; i < voices.length; i++) {
    for (j = 0; j < voices[i].players.length; j++) {
      if (voices[i].players[j].name === 'Moon' && voices[i].players[j].episodesCount > 0) {
        return { voice: voices[i], player: voices[i].players[j] };
      }
    }
  }
  return null;
}

function run() {
  var sample = 'Українські джерела — тест inflate';
  var packed = zlib.deflateSync(Buffer.from(sample, 'utf8'));
  var back = '';
  try {
    back = Buffer.from(ua.jsInflate(new Uint8Array(packed))).toString('utf8');
  } catch (e) {
    report('js-inflate', false, '', e);
  }
  if (back) report('js-inflate', back === sample, back === sample ? packed.length + ' → ' + back.length : JSON.stringify(back));

  var client = ua.createClient({ fetchText: ua.fetchText });
  return client.search('Ван Піс').then(function (list) {
    var ranked = ua.rankResults(list, ['Ван Піс'], '');
    var chosen = null;
    var i;
    for (i = 0; i < ranked.length; i++) {
      if (ranked[i].status !== 'anons') {
        chosen = ranked[i];
        break;
      }
    }
    if (!chosen) throw new Error('немає тайтла для Moon');
    return client.translations(chosen.id).then(function (voices) {
      var found = findMoon(voices);
      if (!found) throw new Error('у відповіді немає плеєра Moon');
      report('moon-плеєр', true, found.voice.name + ' / ' + found.player.episodesCount + ' сер.');
      return client.episodes(chosen.id, found.player.id, found.voice.id, 0, 1).then(function (page) {
        if (!page.episodes.length) throw new Error('немає серії Moon');
        return client.episodeLink(page.episodes[0].id);
      });
    });
  }).then(function (link) {
    var ok = ua.playerKind(link.videoUrl) === 'moon';
    report('moon-посилання', ok, (link.videoUrl || '').split('?')[0]);
    if (!ok) throw new Error('stop');
    return ua.resolveVideo(link.videoUrl, {
      fetchText: ua.fetchText,
      selection: link.selection,
      inflateMode: 'js',
      referer: 'https://animeon.club/'
    });
  }).then(function (stream) {
    var url = stream && stream.url || '';
    var direct = /\.m3u8(\?|$)/i.test(url) && !stream.external;
    report('moon-резолв', direct, direct ? url.split('?')[0] : (stream && stream.reason || 'немає m3u8'));
    if (!direct) return;
    return ua.fetchText(url, { referer: 'https://moonanime.net/', accept: '*/*' }).then(function (body) {
      report('moon-плейлист', body.indexOf('#EXTM3U') === 0, body.length + ' байт');
    }, function (err) {
      report('moon-плейлист', false, '', err);
    });
  });
}

run().then(function () {
  console.log(failed ? 'RESULT FAIL ' + failed : down ? 'RESULT SERVICE_UNAVAILABLE ' + down : 'RESULT PASS');
  process.exit(failed ? 1 : 0);
}, function (err) {
  if (String(err && err.message) !== 'stop') report('moon-ланцюжок', false, '', err);
  console.log(failed ? 'RESULT FAIL ' + failed : down && !failed ? 'RESULT SERVICE_UNAVAILABLE ' + down : 'RESULT FAIL');
  process.exit(failed || !down ? 1 : 0);
});
