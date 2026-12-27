/* Перевірка інтерфейсу компонента ua_sources без браузера й без npm.
   Мінімальний DOM + мінімальний jQuery + заглушки Lampa (Component, Listener, Activity,
   Controller, Scroll, Select, Filter, Explorer, Template, Storage, Timeline, Player, Noty,
   Reguest через Node fetch, Platform). Сценарії:
     1. кнопка на картці фільму;
     2. «Ван Піс» без збереженого джерела → автовибір AnimeON, кнопки фільтра, картки
        online-prestige, рядок історії, вибір озвучки, натискання серії → Lampa.Player.play (m3u8);
     3. «Гаррі Поттер і філософський камінь» зі збереженим AniTube → зміна джерела через
        Lampa.Select на UAFilm → картки фільму → Lampa.Player.play (m3u8).
   Запуск: node scripts/test-ui.js   (через проксі: node -r ./scripts/via-proxy.js scripts/test-ui.js)
   Режим шару даних — змінна UAS_MODE:
     off (за замовчуванням) — «Сервер: Вимкнено», усе локально (через проксі, як раніше);
     server — піднімає stremio/server.js на випадковому порту й вказує його в «Адреса сервера»;
     public — «Сервер: Авто» з адресою за замовчуванням (https://ua-stremio.treamz.me);
     down   — невірна адреса сервера: перший запит падає, далі все локально, список з'являється.
   UAS_BENCH=1 — замість сценаріїв лише заміряти час від відкриття до відмальованого списку
   («Ван Піс» автовибором, «Гаррі Поттер» з UAFilm), холодний і теплий запуск.
   Мережа справжня: якщо сайт не відповідає з цієї мережі, крок падає з поясненням. */
'use strict';
var path = require('path');

/* ======================= Мінімальний DOM ======================= */

var VOID = { img: 1, br: 1, input: 1, meta: 1, link: 1, hr: 1 };
var RAW = { style: 1, script: 1 };

function decode(s) {
  return String(s).replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|nbsp);/gi, function (m, e) {
    var map = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ' };
    if (map[e.toLowerCase()]) return map[e.toLowerCase()];
    if (e[1] === 'x' || e[1] === 'X') return String.fromCharCode(parseInt(e.slice(2), 16));
    return String.fromCharCode(parseInt(e.slice(1), 10));
  });
}
function encode(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function Node(tag) {
  this.tag = tag ? tag.toLowerCase() : '#text';
  this.attrs = {};
  this.children = [];
  this.parent = null;
  this.data = '';
  this._events = {};
}
Node.prototype.cls = function () {
  return String(this.attrs['class'] || '').split(/\s+/).filter(Boolean);
};
Node.prototype.setCls = function (list) {
  this.attrs['class'] = list.join(' ');
};
Node.prototype.appendChild = function (child) {
  if (child.parent) child.parent.removeChild(child);
  child.parent = this;
  this.children.push(child);
};
Node.prototype.insertAt = function (child, index) {
  if (child.parent) child.parent.removeChild(child);
  child.parent = this;
  this.children.splice(index, 0, child);
};
Node.prototype.removeChild = function (child) {
  var i = this.children.indexOf(child);
  if (i >= 0) this.children.splice(i, 1);
  child.parent = null;
};
Node.prototype.textContent = function () {
  if (this.tag === '#text') return this.data;
  return this.children.map(function (c) {
    return c.textContent();
  }).join('');
};
Node.prototype.outer = function () {
  if (this.tag === '#text') return RAW[this.parent && this.parent.tag] ? this.data : encode(this.data);
  var a = '';
  var k;
  for (k in this.attrs) a += ' ' + k + '="' + String(this.attrs[k]).replace(/"/g, '&quot;') + '"';
  if (VOID[this.tag]) return '<' + this.tag + a + '>';
  return '<' + this.tag + a + '>' + this.inner() + '</' + this.tag + '>';
};
Node.prototype.inner = function () {
  return this.children.map(function (c) {
    return c.outer();
  }).join('');
};
/* img: установка src імітує успішне завантаження. */
Object.defineProperty(Node.prototype, 'src', {
  get: function () {
    return this.attrs.src || '';
  },
  set: function (v) {
    this.attrs.src = v;
    var self = this;
    if (this.tag === 'img' && v) setTimeout(function () {
      if (self.onload) self.onload();
    }, 0);
  }
});

function parseHTML(html) {
  var root = new Node('#fragment');
  var stack = [root];
  var re = /<!--[\s\S]*?-->|<\/([a-zA-Z0-9-]+)\s*>|<([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)/g;
  var m;
  html = String(html);
  while ((m = re.exec(html))) {
    var top = stack[stack.length - 1];
    if (m[0].indexOf('<!--') === 0) continue;
    if (m[1]) {
      var name = m[1].toLowerCase();
      var i;
      for (i = stack.length - 1; i > 0; i--) {
        if (stack[i].tag === name) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    if (m[2]) {
      var el = new Node(m[2]);
      var attrRe = /([^\s=>\/]+)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
      var am;
      while ((am = attrRe.exec(m[3] || ''))) {
        var val = am[3] !== undefined ? am[3] : am[4] !== undefined ? am[4] : am[5] !== undefined ? am[5] : '';
        el.attrs[am[1]] = decode(val);
      }
      top.appendChild(el);
      if (RAW[el.tag]) {
        var close = html.toLowerCase().indexOf('</' + el.tag, re.lastIndex);
        if (close < 0) close = html.length;
        var t = new Node();
        t.data = html.slice(re.lastIndex, close);
        el.appendChild(t);
        re.lastIndex = html.indexOf('>', close) + 1 || html.length;
        continue;
      }
      if (!m[4] && !VOID[el.tag]) stack.push(el);
      continue;
    }
    if (m[5]) {
      if (!m[5].trim() && top === root) continue;
      var txt = new Node();
      txt.data = decode(m[5]);
      top.appendChild(txt);
    }
  }
  return root.children.slice();
}

/* Селектори: групи через кому, нащадок (пробіл), дитина (>), тег, #id, .клас. */
function parseCompound(s) {
  var c = { tag: '', id: '', classes: [] };
  var re = /([#.]?)([a-zA-Z0-9_-]+)/g;
  var m;
  while ((m = re.exec(s))) {
    if (m[1] === '#') c.id = m[2];
    else if (m[1] === '.') c.classes.push(m[2]);
    else c.tag = m[2].toLowerCase();
  }
  return c;
}
function matchCompound(node, c) {
  if (node.tag === '#text' || node.tag === '#fragment') return false;
  if (c.tag && node.tag !== c.tag) return false;
  if (c.id && node.attrs.id !== c.id) return false;
  var cls = node.cls();
  var i;
  for (i = 0; i < c.classes.length; i++) if (cls.indexOf(c.classes[i]) < 0) return false;
  return true;
}
function parseSelector(sel) {
  return sel.split(',').map(function (g) {
    var tokens = g.trim().replace(/\s*>\s*/g, ' > ').split(/\s+/);
    var parts = [];
    var comb = ' ';
    tokens.forEach(function (t) {
      if (t === '>') comb = '>';
      else {
        parts.push({ comb: comb, c: parseCompound(t) });
        comb = ' ';
      }
    });
    return parts;
  });
}
function matchChain(node, parts, idx, scope) {
  if (!matchCompound(node, parts[idx].c)) return false;
  if (idx === 0) return true;
  var comb = parts[idx].comb;
  var p = node.parent;
  if (comb === '>') return !!p && p !== scope && matchChain(p, parts, idx - 1, scope);
  while (p && p !== scope) {
    if (matchChain(p, parts, idx - 1, scope)) return true;
    p = p.parent;
  }
  return false;
}
function descendants(node, out) {
  node.children.forEach(function (c) {
    if (c.tag === '#text') return;
    out.push(c);
    descendants(c, out);
  });
  return out;
}
function query(scopeNode, sel) {
  var groups = parseSelector(sel);
  return descendants(scopeNode, []).filter(function (n) {
    return groups.some(function (parts) {
      return matchChain(n, parts, parts.length - 1, scopeNode);
    });
  });
}

/* ======================= Мінімальний jQuery ======================= */

var documentRoot = new Node('html');
var bodyNode = new Node('body');
documentRoot.appendChild(bodyNode);

function JQ(nodes) {
  var i;
  this.length = nodes.length;
  for (i = 0; i < nodes.length; i++) this[i] = nodes[i];
}
JQ.prototype.jquery = 'mini';
function toNodes(x) {
  if (x instanceof JQ) return Array.prototype.slice.call(x);
  if (x instanceof Node) return [x];
  if (Array.isArray(x)) return x;
  if (typeof x === 'string') return parseHTML(x);
  return [];
}
function $(x) {
  if (x instanceof JQ) return x;
  if (x instanceof Node) return new JQ([x]);
  if (Array.isArray(x)) return new JQ(x);
  if (typeof x === 'string') {
    var s = x.trim();
    if (s[0] === '<') return new JQ(parseHTML(s));
    if (s === 'body') return new JQ([bodyNode]);
    return new JQ(query(documentRoot, s));
  }
  return new JQ([]);
}
var P = JQ.prototype;
P.each = function (fn) {
  var i;
  for (i = 0; i < this.length; i++) fn.call(this[i], i, this[i]);
  return this;
};
P.toArray = function () {
  return Array.prototype.slice.call(this);
};
P.find = function (sel) {
  var out = [];
  this.each(function (i, n) {
    query(n, sel).forEach(function (m) {
      if (out.indexOf(m) < 0) out.push(m);
    });
  });
  return new JQ(out);
};
P.first = function () {
  return new JQ(this.length ? [this[0]] : []);
};
P.last = function () {
  return new JQ(this.length ? [this[this.length - 1]] : []);
};
P.eq = function (i) {
  return new JQ(this[i] ? [this[i]] : []);
};
P.parent = function () {
  return new JQ(this.length && this[0].parent ? [this[0].parent] : []);
};
P.append = function (x) {
  if (!this.length) return this;
  var target = this[0];
  toNodes(x).forEach(function (n) {
    target.appendChild(n);
  });
  return this;
};
P.prepend = function (x) {
  if (!this.length) return this;
  var target = this[0];
  toNodes(x).reverse().forEach(function (n) {
    target.insertAt(n, 0);
  });
  return this;
};
P.after = function (x) {
  if (!this.length || !this[0].parent) return this;
  var ref = this[0];
  var parent = ref.parent;
  toNodes(x).reverse().forEach(function (n) {
    parent.insertAt(n, parent.children.indexOf(ref) + 1);
  });
  return this;
};
P.before = function (x) {
  if (!this.length || !this[0].parent) return this;
  var ref = this[0];
  var parent = ref.parent;
  toNodes(x).forEach(function (n) {
    parent.insertAt(n, parent.children.indexOf(ref));
  });
  return this;
};
P.remove = function () {
  return this.each(function (i, n) {
    if (n.parent) n.parent.removeChild(n);
  });
};
P.empty = function () {
  return this.each(function (i, n) {
    n.children.slice().forEach(function (c) {
      n.removeChild(c);
    });
  });
};
P.text = function (v) {
  if (v === undefined) return this.toArray().map(function (n) {
    return n.textContent();
  }).join('');
  return this.each(function (i, n) {
    n.children.slice().forEach(function (c) {
      n.removeChild(c);
    });
    var t = new Node();
    t.data = String(v);
    n.appendChild(t);
  });
};
P.html = function (v) {
  if (v === undefined) return this.length ? this[0].inner() : '';
  return this.each(function (i, n) {
    n.children.slice().forEach(function (c) {
      n.removeChild(c);
    });
    parseHTML(String(v)).forEach(function (c) {
      n.appendChild(c);
    });
  });
};
P.attr = function (k, v) {
  if (v === undefined) return this.length ? this[0].attrs[k] : undefined;
  return this.each(function (i, n) {
    n.attrs[k] = String(v);
  });
};
P.prop = function (k) {
  if (!this.length) return undefined;
  if (k === 'outerHTML') return this[0].outer();
  return this[0][k];
};
P.css = function () {
  return this;
};
P.addClass = function (c) {
  return this.each(function (i, n) {
    var list = n.cls();
    c.split(/\s+/).forEach(function (x) {
      if (x && list.indexOf(x) < 0) list.push(x);
    });
    n.setCls(list);
  });
};
P.removeClass = function (c) {
  return this.each(function (i, n) {
    var rm = c.split(/\s+/);
    n.setCls(n.cls().filter(function (x) {
      return rm.indexOf(x) < 0;
    }));
  });
};
P.toggleClass = function (c, state) {
  return this.each(function (i, n) {
    var on = state === undefined ? n.cls().indexOf(c) < 0 : !!state;
    if (on) $(n).addClass(c);
    else $(n).removeClass(c);
  });
};
P.hasClass = function (c) {
  return this.toArray().some(function (n) {
    return n.cls().indexOf(c) >= 0;
  });
};
P.on = function (events, fn) {
  return this.each(function (i, n) {
    events.split(/\s+/).forEach(function (ev) {
      (n._events[ev] = n._events[ev] || []).push(fn);
    });
  });
};
P.off = function (events) {
  return this.each(function (i, n) {
    events.split(/\s+/).forEach(function (ev) {
      delete n._events[ev];
    });
  });
};
P.trigger = function (ev, data) {
  return this.each(function (i, n) {
    (n._events[ev] || []).slice().forEach(function (fn) {
      fn.call(n, { type: ev, target: n, data: data });
    });
  });
};

/* ======================= Заглушки Lampa ======================= */

var log = { players: [], playlists: [], selects: [], pushes: [], noty: [], controller: [] };
var store = {};
var templates = {};
var components = {};
var listeners = {};
var activeActivity = null;

function lampaHash(input) {
  var str = String(input || '');
  var h = 0;
  var i;
  for (i = 0; i < str.length; i++) {
    h = ((h << 5) - h) + str.charCodeAt(i);
    h = h & h;
  }
  return String(Math.abs(h));
}

function Scroll() {
  var html = $('<div class="scroll"><div class="scroll__content"><div class="scroll__body"></div></div></div>');
  var body = html.find('.scroll__body');
  this.render = function () {
    return html;
  };
  this.body = function () {
    return body;
  };
  this.append = function (el) {
    body.append(el);
  };
  this.clear = function () {
    body.empty();
  };
  this.minus = function () {};
  this.update = function () {};
  this.destroy = function () {
    html.remove();
  };
}

function Explorer(object) {
  var html = $('<div class="explorer"><div class="explorer__left"></div><div class="explorer__files"><div class="explorer__files-head hide"></div><div class="explorer__files-body"></div></div></div>');
  this.object = object;
  this.render = function () {
    return html;
  };
  this.appendHead = function (el) {
    html.find('.explorer__files-head').append(el).toggleClass('hide', false);
  };
  this.appendFiles = function (el) {
    html.find('.explorer__files-body').append(el);
  };
  this.destroy = function () {
    html.remove();
  };
}

/* Як Lampa.Filter у ядрі: кнопки пошуку, сортування (тут — «Джерело») і фільтра. */
function Filter(params) {
  var self = this;
  var line = $('<div class="torrent-filter">' +
    '<div class="simple-button simple-button--filter selector filter--search"><svg></svg><div class="hide"></div></div>' +
    '<div class="simple-button simple-button--filter selector filter--sort"><span>Сортувати</span><div class="hide"></div></div>' +
    '<div class="simple-button simple-button--filter selector filter--filter"><span>Фільтр</span><div class="hide"></div></div>' +
    '</div>');
  var wrap = $('<div class="scroll scroll--horizontal"></div>').append(line);
  var data = { sort: [], filter: [] };
  this.params = params;
  line.find('.filter--search').on('hover:enter', function () {
    Lampa.Input.edit({ value: params.search || '' }, function (v) {
      self.onSearch(v);
    });
  });
  line.find('.filter--sort').on('hover:enter', function () {
    self.show('Сортувати', 'sort');
  });
  line.find('.filter--filter').on('hover:enter', function () {
    self.show('Фільтр', 'filter');
  });
  this.show = function (title, type) {
    var where = data[type];
    Lampa.Select.show({
      title: title,
      type: type,
      items: where,
      onBack: self.onBack,
      onSelect: function (a) {
        where.forEach(function (e) {
          e.selected = false;
        });
        a.selected = true;
        if (a.items) {
          Lampa.Select.show({
            title: a.title,
            items: a.items,
            onBack: function () {
              self.show(title, type);
            },
            onSelect: function (b) {
              self.onSelect(type, a, b);
              self.show(title, type);
            }
          });
        } else self.onSelect(type, a);
      }
    });
  };
  this.set = function (type, items) {
    data[type] = items;
    line.find('.filter--' + type).toggleClass('hide', !items.length);
  };
  this.get = function (type) {
    return data[type];
  };
  this.chosen = function (type, select) {
    line.find('.filter--' + type + ' > div').html(select.join(', ')).toggleClass('hide', !select.length);
  };
  this.render = function () {
    return wrap;
  };
  this.destroy = function () {
    wrap.remove();
  };
}

var Select = {
  last: null,
  show: function (params) {
    Select.last = params;
    log.selects.push(params);
    $('body').addClass('selectbox--open');
  },
  close: function () {
    $('body').removeClass('selectbox--open');
    if (Select.last && Select.last.onBack) Select.last.onBack();
  }
};

var Lampa = {
  Storage: {
    get: function (k, d) {
      return store.hasOwnProperty(k) ? JSON.parse(store[k]) : d;
    },
    set: function (k, v) {
      store[k] = JSON.stringify(v);
    },
    field: function (k) {
      return Lampa.Storage.get(k);
    }
  },
  Component: {
    add: function (name, c) {
      components[name] = c;
    }
  },
  Listener: {
    follow: function (name, fn) {
      (listeners[name] = listeners[name] || []).push(fn);
    },
    send: function (name, e) {
      (listeners[name] || []).forEach(function (fn) {
        fn(e);
      });
    }
  },
  Activity: {
    push: function (o) {
      log.pushes.push(o);
    },
    backward: function () {
      log.controller.push('backward');
    },
    active: function () {
      return { activity: activeActivity };
    }
  },
  Controller: {
    items: {},
    current: '',
    add: function (name, o) {
      Lampa.Controller.items[name] = o;
    },
    toggle: function (name) {
      Lampa.Controller.current = name;
      log.controller.push('toggle:' + name);
      var c = Lampa.Controller.items[name];
      if (c && c.toggle) c.toggle();
    },
    enabled: function () {
      return { name: Lampa.Controller.current };
    },
    collectionSet: function () {},
    collectionFocus: function () {}
  },
  Scroll: Scroll,
  Explorer: Explorer,
  Filter: Filter,
  Select: Select,
  Template: {
    add: function (name, html) {
      templates[name] = html;
    },
    get: function (name, vars, asString) {
      var html = templates[name] || '';
      var k;
      for (k in vars || {}) html = html.replace(new RegExp('{' + k + '}', 'g'), vars[k]);
      return asString ? html : $(html);
    }
  },
  Timeline: {
    view: function (hash) {
      return { hash: hash, percent: 0, time: 0, duration: 0 };
    },
    render: function (v) {
      return $('<div class="time-line" data-hash="' + v.hash + '"></div>');
    }
  },
  Player: {
    play: function (file) {
      log.players.push(file);
    },
    playlist: function (list) {
      log.playlists.push(list);
    }
  },
  Noty: {
    show: function (t) {
      log.noty.push(String(t));
    }
  },
  Loading: { start: function () {}, stop: function () {} },
  Platform: {
    is: function () {
      return false;
    }
  },
  Utils: {
    hash: lampaHash,
    secondsToTime: function (sec) {
      var m = Math.floor(sec / 60);
      return Math.floor(m / 60) + ':' + ('0' + m % 60).slice(-2);
    }
  },
  Input: {
    edit: function (params, cb) {
      Lampa.Input.lastParams = params;
      Lampa.Input.lastCallback = cb;
    }
  },
  SettingsApi: { addComponent: function () {}, addParam: function () {} },
  /* «Нативний» запит Android: заголовки передаються як є, через Node fetch. */
  Reguest: function () {
    var timeout = 20000;
    this.timeout = function (t) {
      timeout = t;
    };
    this.clear = function () {};
    this['native'] = function (url, ok, fail, post, params) {
      var ctrl = new AbortController();
      var timer = setTimeout(function () {
        ctrl.abort();
      }, timeout);
      fetch(url, {
        method: post ? 'POST' : 'GET',
        body: post || undefined,
        headers: params && params.headers || {},
        signal: ctrl.signal
      }).then(function (res) {
        return res.text().then(function (text) {
          clearTimeout(timer);
          if (res.ok) ok(text);
          else fail({ status: res.status, responseText: text });
        });
      }).catch(function () {
        clearTimeout(timer);
        fail({ status: 0 });
      });
    };
  }
};

global.Lampa = Lampa;
global.$ = $;
global.appready = true;

/* ======================= Перевірки ======================= */

var failed = 0;
function check(name, ok, extra) {
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (extra ? '  ' + extra : ''));
  if (!ok) failed++;
  return ok;
}

function waitFor(fn, ms) {
  var until = Date.now() + (ms || 90000);
  return new Promise(function (resolve, reject) {
    (function tick() {
      var v;
      try {
        v = fn();
      } catch (e) {
        v = null;
      }
      if (v) return resolve(v);
      if (Date.now() > until) return reject(new Error('час очікування вичерпано'));
      setTimeout(tick, 200);
    })();
  });
}

function makeActivity() {
  return {
    loading: false,
    loader: function (s) {
      this.loading = !!s;
    },
    toggle: function () {
      Lampa.Controller.toggle('content');
    }
  };
}

function open(movie) {
  var Comp = components.ua_sources;
  var object = { url: '', title: 'Українські джерела', component: 'ua_sources', movie: movie, search_one: movie.title || movie.name, search_two: movie.original_title || movie.original_name, page: 1 };
  var comp = new Comp(object);
  comp.activity = makeActivity();
  activeActivity = comp.activity;
  var html = comp.create();
  bodyNode.appendChild(html[0]);
  comp.start();
  return { comp: comp, html: comp.render(), object: object };
}

function cards(html) {
  return html.find('.online-prestige--full');
}

function emptyBox(html) {
  return html.find('.online-empty');
}

function settled(view) {
  return !view.comp.activity.loading && (cards(view.html).length || emptyBox(view.html).length);
}

function selectSort(view, id) {
  view.html.find('.filter--sort').trigger('hover:enter');
  var sel = Select.last;
  var item = (sel.items || []).filter(function (i) {
    return i.source === id;
  })[0];
  return { sel: sel, item: item };
}

function short(u) {
  return String(u || '').split('?')[0].slice(0, 100);
}

var MODE = process.env.UAS_MODE || 'off';
var serverChild = null;

/* Режим шару даних задаємо налаштуваннями, як це зробив би користувач. */
function setupMode() {
  console.log('--- режим шару даних: ' + MODE);
  if (MODE === 'off') {
    Lampa.Storage.set('uas_server', 'off');
    return Promise.resolve();
  }
  if (MODE === 'down') {
    Lampa.Storage.set('uas_server_url', 'http://127.0.0.1:9');
    return Promise.resolve();
  }
  if (MODE !== 'server') return Promise.resolve();
  var port = 20000 + Math.floor(Math.random() * 20000);
  serverChild = require('child_process').spawn(process.execPath, [path.join(__dirname, '..', 'stremio', 'server.js')], {
    env: Object.assign({}, process.env, { PORT: String(port) }),
    stdio: ['ignore', 'ignore', 'inherit']
  });
  var base = 'http://127.0.0.1:' + port;
  Lampa.Storage.set('uas_server_url', base);
  return waitFor(function () {
    return fetchHealth(base);
  }, 15000).then(function () {
    console.log('INFO  локальний сервер ' + base);
  });
}

var healthOk = false;
function fetchHealth(base) {
  if (healthOk) return true;
  require('http').get(base + '/api/v1/health', function (res) {
    res.resume();
    if (res.statusCode === 200) healthOk = true;
  }).on('error', function () {});
  return false;
}

function stopServer() {
  if (serverChild) serverChild.kill();
}

/* Підсумок режиму: скільки запитів пішло на сервер, скільки локально, чи був фолбек. */
function checkMode() {
  var srv = Lampa.ua_sources_server;
  var st = srv.stats;
  console.log('INFO  сервер: запитів ' + st.calls + ', фолбеків ' + st.fallbacks + ', локальних запитів до сайтів ' + st.localFetches);
  if (MODE === 'off') check('режим «Вимкнено»: жодного запиту до сервера', st.calls === 0, st.calls + ' запитів');
  if (MODE === 'server' || MODE === 'public') {
    check('режим «Сервер»: дані з сервера, без падінь', st.calls > 0 && st.fallbacks === 0, st.calls + ' запитів, ' + st.fallbacks + ' фолбеків');
    check('режим «Сервер»: на сайти напряму майже нічого (лише те, що сервер не встиг)', st.localFetches <= 10, st.localFetches + ' локальних запитів');
  }
  if (MODE === 'down') {
    check('сервер лежить: падіння запам\'ятовано (сервер відкладено на кілька хвилин)', srv.state().downUntil > Date.now(), new Date(srv.state().downUntil).toISOString());
    check('сервер лежить: без повторних очікувань — до сервера лише 1–2 запити', st.calls >= 1 && st.calls <= 2, st.calls + ' запитів');
    check('сервер лежить: далі все локально', st.localFetches > 0, st.localFetches + ' локальних запитів');
  }
}

require(path.join(__dirname, '..', 'online.js'));

function testBoot() {
  check('компонент ua_sources зареєстровано', typeof components.ua_sources === 'function');
  check('шаблони uas_prestige_* додано в Lampa.Template', !!templates.uas_prestige_full && templates.uas_prestige_full.indexOf('online-prestige__timeline') > 0);
  check('стилі #uas_style у body, обмежені .uas_online', $('#uas_style').length === 1 && $('#uas_style').text().indexOf('.uas_online .online-prestige{') >= 0);
}

function testButton() {
  var render = $('<div class="full-start-new"><div class="full-start-new__buttons"><div class="full-start__button selector view--torrent"><span>Торренти</span></div><div class="full-start__button selector button--book"></div></div></div>');
  var movie = { id: 671, title: 'Гаррі Поттер і філософський камінь', original_title: 'Harry Potter and the Philosopher\'s Stone', release_date: '2001-11-16', source: 'tmdb' };
  Lampa.Listener.send('full', { type: 'complite', data: { movie: movie }, object: { activity: { render: function () { return render; } } } });
  var btn = render.find('.view--ua-sources');
  check('кнопка на картці: одна, класи full-start__button selector', btn.length === 1 && btn.hasClass('full-start__button') && btn.hasClass('selector'));
  check('кнопка: іконка svg + підпис', btn.find('svg').length === 1 && btn.find('span').text() === 'Українські джерела');
  var buttons = render.find('.full-start-new__buttons')[0].children;
  check('кнопка стоїть одразу після торентів, чужі кнопки на місці', buttons[0].cls().indexOf('view--torrent') >= 0 && buttons[1] === btn[0] && buttons.length === 3);
  btn.trigger('hover:enter');
  var push = log.pushes[log.pushes.length - 1] || {};
  check('натискання відкриває Activity ua_sources з movie і search', push.component === 'ua_sources' && push.movie === movie && push.search_two === movie.original_title);
  Lampa.Listener.send('full', { type: 'complite', data: { movie: movie }, object: { activity: { render: function () { return render; } } } });
  check('повторна подія не дублює кнопку', render.find('.view--ua-sources').length === 1);
}

function testOnePiece() {
  console.log('--- «Ван Піс»: автовибір джерела');
  var movie = { id: 37854, name: 'Ван Піс', original_name: 'One Piece', first_air_date: '1999-10-20', number_of_seasons: 22, source: 'tmdb' };
  var view = open(movie);
  var html = view.html;
  check('Explorer + фільтр: кнопки пошуку, «Джерело», «Фільтр»', html.hasClass('uas_online') && html.find('.explorer__files-head .filter--search').length === 1 && html.find('.filter--sort span').text() === 'Джерело' && html.find('.filter--filter span').text() === 'Фільтр');
  check('одразу йде пошук (loader), без екрана вибору джерела', view.comp.activity.loading === true && !html.find('.online-prestige--folder').length);
  return waitFor(function () {
    return settled(view);
  }, 120000).then(function () {
    var chosen = html.find('.filter--sort > div').text();
    check('джерело за замовчуванням — AnimeON (перше, де знайдено)', chosen === 'AnimeON', 'плашка: «' + chosen + '»');
    var list = cards(html);
    check('картки серій online-prestige', list.length > 0, list.length + ' шт.');
    if (!list.length) {
      console.log('      ' + emptyBox(html).text().replace(/\s+/g, ' ').slice(0, 200));
      return null;
    }
    var first = list.eq(0);
    check('картка: img, номер серії, назва, timeline, info', first.find('.online-prestige__img').length === 1 && first.find('.online-prestige__title').text().indexOf('Серія') === 0 && first.find('.online-prestige__timeline .time-line').length === 1 && first.find('.online-prestige__info span').length >= 1, first.find('.online-prestige__title').text() + ' · ' + first.find('.online-prestige__info').text());
    return waitFor(function () {
      return first.find('.online-prestige__episode-number').length;
    }, 3000).then(function () {
      check('крупний номер серії поверх кадру', first.find('.online-prestige__episode-number').text() === '01', first.find('.online-prestige__episode-number').text());
    }, function () {
      check('крупний номер серії поверх кадру', false);
    }).then(function () {
      var hist = html.find('.online-prestige-watched .online-prestige-watched__body').text();
      check('рядок історії: «Немає історії перегляду»', hist === 'Немає історії перегляду', hist);
      var filterBadge = html.find('.filter--filter > div').text();
      check('плашка «Фільтр» показує поточну озвучку', filterBadge.length > 0, filterBadge);

      var s = selectSort(view, 'uafilm');
      check('«Джерело» відкриває Lampa.Select зі списком джерел', s.sel && s.sel.items.length >= 5 && !!s.item && s.sel.items.filter(function (i) { return i.selected; })[0].source === 'animeon', s.sel.items.map(function (i) { return i.title; }).join(', '));
      Select.close();

      html.find('.filter--filter').trigger('hover:enter');
      var fsel = Select.last;
      var voice = (fsel.items || []).filter(function (i) { return i.stype === 'voice'; })[0];
      var query = (fsel.items || []).filter(function (i) { return i.stype === 'query'; })[0];
      check('«Фільтр»: озвучка й «Інший запит»', !!query && !!voice && voice.items.length > 1, (fsel.items || []).map(function (i) { return i.title + (i.subtitle ? ' [' + i.subtitle + ']' : ''); }).join(' | '));
      Select.close();

      var key1 = first.attr('data-uas-key');
      return waitFor(function () {
        return key1 && Lampa.ua_sources_streams.get(key1);
      }, 90000).then(function (cached) {
        check('(а) після відмалювання кэш потоків наповнюється для першої серії (префетч)', !!cached && !!cached.url, short(cached.url));
        return null;
      }, function (e) {
        check('(а) після відмалювання кэш потоків наповнюється для першої серії (префетч)', false, e.message + ' key=' + key1);
      }).then(function () {
        var players = log.players.length;
        first.trigger('hover:enter');
        var sync = log.players.length > players;
        check('(б) потік у кэші → Lampa.Player.play викликано синхронно, до виходу з hover:enter', sync);
        return waitFor(function () {
          return log.players.length > players ? log.players[log.players.length - 1] : null;
        }, 90000);
      }).then(function (file) {
        check('натискання серії → Lampa.Player.play з m3u8', /\.m3u8/i.test(file.url), short(file.url));
        check('(а) браузер: перша серія грає Moon напряму (moonanime, без проксі)', /^https:\/\/[^\/]*moon(anime|cdn)\./i.test(file.url) && file.url.indexOf('lampa-ua-proxy') < 0, short(file.url));
        check('(а) мета-рядок картки показує фактичний плеєр Moon', first.find('.uas_player').text() === 'Moon', first.find('.uas_player').text());
        check('у браузері Referer у файлі не передається', !file.headers, JSON.stringify(file.headers || null));
        check('у файлі є timeline з тим самим хешем, що й у картки', file.timeline && first.find('.time-line').attr('data-hash') === file.timeline.hash);
        var pl = log.playlists[log.playlists.length - 1] || [];
        check('плейлист серій передано в Lampa.Player.playlist', pl.length === list.length, pl.length + ' елем.');
        var hist2 = html.find('.online-prestige-watched__body').text();
        check('рядок історії: «Продовжити: серія 1»', hist2.indexOf('Продовжити: серія 1') >= 0, hist2);
        var saved = Lampa.Storage.get('uas_choice', {})['tmdb:37854'] || {};
        check('джерело збережено для картки', saved.source === 'animeon');
        return testPlaylistCell(pl, list).then(function () {
          return testIosGesture(html, list);
        }).then(function () {
          return testBrowserAshdi(view);
        }).then(function () {
          return voice;
        });
      }).then(function (voice) {
        if (voice && voice.items.length > 1) {
          html.find('.filter--filter').trigger('hover:enter');
          var group = Select.last.items.filter(function (i) { return i.stype === 'voice'; })[0];
          Select.last.onSelect(group);
          var other = group.items[1];
          Select.last.onSelect(other);
          return waitFor(function () {
            return settled(view) && html.find('.filter--filter > div').text().indexOf(other.title.split(' · ')[0]) >= 0;
          }, 60000).then(function () {
            check('зміна озвучки через «Фільтр» перемальовує серії', cards(html).length > 0, other.title + ': ' + cards(html).length + ' сер.');
          }, function () {
            check('зміна озвучки через «Фільтр» перемальовує серії', false, other.title);
          });
        }
        return null;
      }, function (e) {
        check('натискання серії → Lampa.Player.play з m3u8', false, e.message + '; noty: ' + log.noty.slice(-2).join(' | '));
      });
    }).then(function () {
      view.comp.destroy();
    });
  }, function (e) {
    check('пошук «Ван Піс» завершився', false, e.message);
    view.comp.destroy();
  });
}

/* ---------- Вибір плеєра у «Фільтр» ---------- */

function lastKeyPart(key) {
  var parts = String(key || '').split('|');
  return parts[parts.length - 1];
}

/* Обирає «Плеєр: name» ('' — «Авто») і чекає перемальованого списку з новим порядком у ключі. */
function choosePlayer(view, name) {
  var html = view.html;
  html.find('.filter--filter').trigger('hover:enter');
  var g = (Select.last.items || []).filter(function (i) {
    return i.stype === 'player';
  })[0];
  if (!g) return Promise.reject(new Error('у «Фільтр» немає пункту «Плеєр»'));
  var item = g.items.filter(function (i) {
    return name ? i.player === name : !i.player;
  })[0];
  if (!item) return Promise.reject(new Error('немає плеєра ' + name + ' серед: ' + g.items.map(function (i) { return i.title; }).join(', ')));
  Select.last.onSelect(g);
  Select.last.onSelect(item);
  return waitFor(function () {
    if (view.comp.activity.loading) return null;
    var c = cards(html).eq(0);
    var k = c.attr('data-uas-key');
    if (!k) return null;
    if (name && lastKeyPart(k).indexOf(name) !== 0) return null;
    return { card: c, labels: g.items.map(function (i) { return i.title; }) };
  }, 60000);
}

function clickAndWait(cardEl) {
  var players = log.players.length;
  cardEl.trigger('hover:enter');
  return waitFor(function () {
    return log.players.length > players ? log.players[log.players.length - 1] : null;
  }, 90000);
}

function proxiedHls(url, hostRe) {
  var m = /^https:\/\/lampa-ua-proxy\.treamz\.me\/\?url=([^&]+)&hls=1$/.exec(String(url));
  return !!m && hostRe.test(decodeURIComponent(m[1]));
}

/* (в) вибір «Плеєр: Ashdi» зберігається й змінює URL; (г) Ashdi у браузері — через проксі &hls=1. */
function testBrowserAshdi(view) {
  console.log('--- «Плеєр» у фільтрі (браузер)');
  return choosePlayer(view, 'Ashdi').then(function (r) {
    var saved = ((Lampa.Storage.get('uas_choice', {})['tmdb:37854'] || {}).by || {}).animeon || {};
    check('(в) «Фільтр» має пункт «Плеєр»: Авто + плеєри озвучки з кількістю серій', r.labels[0] === 'Авто' && r.labels.length >= 3, r.labels.join(', '));
    check('(в) вибір «Плеєр: Ashdi» збережено для картки', saved.player === 'Ashdi', JSON.stringify(saved));
    check('(в) плашка «Фільтр» показує плеєр', / · Ashdi$/.test(view.html.find('.filter--filter > div').text()), view.html.find('.filter--filter > div').text());
    check('(в) ключ кешу врахував обраний плеєр', lastKeyPart(r.card.attr('data-uas-key')).indexOf('Ashdi') === 0, lastKeyPart(r.card.attr('data-uas-key')));
    return clickAndWait(r.card).then(function (file) {
      check('(в)(г) з «Плеєр: Ashdi» у браузері URL — Ashdi через проксі &hls=1', proxiedHls(file.url, /^https:\/\/([a-z0-9-]+\.)*ashdi\.vip\//i), short(file.url));
      check('(в) мета-рядок картки: Ashdi', r.card.find('.uas_player').text() === 'Ashdi', r.card.find('.uas_player').text());
    });
  }).then(function () {
    return choosePlayer(view, '');
  }).then(function () {
    var saved = ((Lampa.Storage.get('uas_choice', {})['tmdb:37854'] || {}).by || {}).animeon || {};
    check('(в) повернення до «Плеєр: Авто» збережено', saved.player === '', JSON.stringify(saved));
  }, function (e) {
    check('(в) вибір плеєра у «Фільтр»', false, e.message + '; noty: ' + log.noty.slice(-2).join(' | '));
  });
}

/* (б) Android: Ashdi перший і напряму; «Плеєр: Moon» — через проксі &hls=1. */
function testAndroid() {
  console.log('--- Android: порядок плеєрів і проксі Moon');
  var realIs = Lampa.Platform.is;
  Lampa.Platform.is = function (p) {
    return p === 'android';
  };
  function restore() {
    Lampa.Platform.is = realIs;
  }
  var movie = { id: 37854, name: 'Ван Піс', original_name: 'One Piece', first_air_date: '1999-10-20', number_of_seasons: 22, source: 'tmdb' };
  /* Попередній сценарій міг лишити іншу озвучку (лише Fenix) — повертаємо Togarashi, «Авто». */
  var all = Lampa.Storage.get('uas_choice', {});
  var c = all['tmdb:37854'] || {};
  c.source = 'animeon';
  c.by = c.by || {};
  c.by.animeon = c.by.animeon || {};
  c.by.animeon.voice = 'Togarashi';
  c.by.animeon.player = '';
  all['tmdb:37854'] = c;
  Lampa.Storage.set('uas_choice', all);
  var view = open(movie);
  var html = view.html;
  return waitFor(function () {
    return settled(view) && cards(html).length;
  }, 120000).then(function () {
    var first = cards(html).eq(0);
    check('(б) Android: у ключі й мета-рядку Ashdi перший', lastKeyPart(first.attr('data-uas-key')).indexOf('Ashdi') === 0 && first.find('.uas_player').text() === 'Ashdi', lastKeyPart(first.attr('data-uas-key')));
    return clickAndWait(first);
  }).then(function (file) {
    check('(б) Android: перша серія грає Ashdi напряму', /^https:\/\/([a-z0-9-]+\.)*ashdi\.vip\/.*\.m3u8/i.test(file.url), short(file.url));
    check('(б) Android: Referer для нативного плеєра лишився', !!(file.headers && file.headers.Referer), JSON.stringify(file.headers || null));
    return choosePlayer(view, 'Moon');
  }).then(function (r) {
    check('(б) Android: «Плеєр: Moon» у плашці фільтра', / · Moon$/.test(html.find('.filter--filter > div').text()), html.find('.filter--filter > div').text());
    return clickAndWait(r.card);
  }).then(function (file) {
    check('(б) Android: Moon іде через lampa-ua-proxy.treamz.me/?url=…&hls=1', proxiedHls(file.url, /^https:\/\/([a-z0-9-]+\.)*moon(anime|cdn)\./i), short(file.url));
    return choosePlayer(view, '');
  }).then(function () {
    restore();
    view.comp.destroy();
  }, function (e) {
    check('(б) Android: сценарій', false, e.message + '; noty: ' + log.noty.slice(-2).join(' | '));
    restore();
    view.comp.destroy();
  });
}

/* Плейлист: наступна серія префетчиться після старту поточної, і url(call) комірки
   віддає потік з кэшу синхронно — автоперехід не впирається в автозапуск. */
function testPlaylistCell(pl, list) {
  var key2 = list.eq(1).attr('data-uas-key');
  var cell = pl[1];
  if (!check('плейлист: друга серія — комірка з url(call)', cell && typeof cell.url === 'function')) return Promise.resolve();
  return waitFor(function () {
    return Lampa.ua_sources_streams.get(key2);
  }, 90000).then(function () {
    var called = false;
    cell.url(function () {
      called = true;
    });
    check('плейлист: наступна серія вже в кэші, url(call) викликає call синхронно', called && /\.m3u8/i.test(cell.url), short(cell.url));
  }, function (e) {
    check('плейлист: наступна серія префетчиться в кэш', false, e.message);
  });
}

/* (в) iOS: підставляємо UA iPhone. Без кэшу перше натискання лише резолвить і просить
   натиснути ще раз (play не викликається), друге — грає синхронно з кэшу. */
function setUserAgent(ua) {
  Object.defineProperty(global, 'navigator', { value: { userAgent: ua, maxTouchPoints: 5 }, configurable: true, writable: true });
}

function testIosGesture(html, list) {
  var realNav = Object.getOwnPropertyDescriptor(global, 'navigator');
  setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1');
  function restore() {
    if (realNav) Object.defineProperty(global, 'navigator', realNav);
    else delete global.navigator;
  }
  var target = null;
  var i;
  for (i = 9; i < list.length; i++) {
    var key = $(list[i]).attr('data-uas-key');
    if (key && !Lampa.ua_sources_streams.get(key)) {
      target = $(list[i]);
      break;
    }
  }
  if (!check('(в) iOS: є картка без кэшу', !!target)) {
    restore();
    return Promise.resolve();
  }
  var name = target.find('.online-prestige__title').text();
  var players = log.players.length;
  var notes = log.noty.length;
  target.trigger('hover:enter');
  check('(в) iOS: перше натискання без кэшу не викликає play одразу', log.players.length === players, name);
  return waitFor(function () {
    return log.noty.slice(notes).some(function (t) {
      return /натисніть ще раз/.test(t);
    });
  }, 90000).then(function () {
    check('(в) iOS: після резолву play не викликано, показано «Відео готове — натисніть ще раз»', log.players.length === players, log.noty.slice(notes).join(' | '));
    check('(в) iOS: картка позначена як готова', target.hasClass('uas_ready') && target.find('.uas_ready__badge').length === 1);
    target.trigger('hover:enter');
    var sync = log.players.length === players + 1;
    var file = log.players[log.players.length - 1] || {};
    check('(в) iOS: друге натискання грає синхронно з кэшу', sync && /\.m3u8/i.test(file.url), short(file.url));
    check('(в) iOS: без заголовка Referer', !file.headers);
  }, function (e) {
    check('(в) iOS: підказка «натисніть ще раз»', false, e.message + '; noty: ' + log.noty.slice(-2).join(' | '));
  }).then(restore, function (e) {
    restore();
    throw e;
  });
}

function testHarryPotter() {
  console.log('--- «Гаррі Поттер і філософський камінь»: збережене джерело + зміна через Select');
  var movie = { id: 671, title: 'Гаррі Поттер і філософський камінь', original_title: 'Harry Potter and the Philosopher\'s Stone', release_date: '2001-11-16', runtime: 152, source: 'tmdb' };
  var choice = Lampa.Storage.get('uas_choice', {});
  choice['tmdb:671'] = { source: 'anitube', ts: Date.now() };
  Lampa.Storage.set('uas_choice', choice);
  var view = open(movie);
  var html = view.html;
  return waitFor(function () {
    return settled(view);
  }, 90000).then(function () {
    check('відкрито збережене джерело AniTube', html.find('.filter--sort > div').text() === 'AniTube');
    if (emptyBox(html).length) {
      check('порожньо: заглушка online-empty з кнопками «Інший запит» і «Змінити джерело»', html.find('.online-empty__button').length === 2, html.find('.online-empty__title').text());
      Lampa.Input.lastParams = null;
      $(html.find('.online-empty__button').toArray().filter(function (n) {
        return $(n).text() === 'Інший запит';
      })).trigger('hover:enter');
      check('«Інший запит» відкриває Lampa.Input з назвою картки', !!Lampa.Input.lastParams && /Гаррі Поттер|Harry Potter/.test(Lampa.Input.lastParams.value), Lampa.Input.lastParams && Lampa.Input.lastParams.value);
    } else {
      console.log('INFO  AniTube щось знайшов для «Гаррі Поттер»: ' + cards(html).length + ' карт.');
    }
  }, function (e) {
    check('відкриття AniTube', false, e.message);
  }).then(function () {
    var s = selectSort(view, 'uafilm');
    if (!check('UAFilm є в Lampa.Select «Джерело»', !!s.item)) return null;
    s.sel.onSelect(s.item);
    check('після вибору Select закрито, керування повернуто списку', !$('body').hasClass('selectbox--open') && Lampa.Controller.current === 'content');
    return waitFor(function () {
      return html.find('.filter--sort > div').text() === 'UAFilm' && settled(view);
    }, 120000).then(function () {
      var list = cards(html);
      check('UAFilm: картки фільму (озвучки окремими картками)', list.length > 0, list.length + ' шт.: ' + list.toArray().map(function (n) { return $(n).find('.online-prestige__info').text(); }).join(' | ').slice(0, 160));
      if (!list.length) {
        console.log('      ' + emptyBox(html).text().replace(/\s+/g, ' ').slice(0, 200));
        return null;
      }
      var first = list.eq(0);
      check('картка фільму: назва фільму, тривалість, без номера серії', first.find('.online-prestige__title').text().indexOf('Гаррі Поттер') >= 0 && first.find('.online-prestige__time').text() === '2:32' && !first.find('.online-prestige__episode-number').length, first.find('.online-prestige__title').text() + ' · ' + first.find('.online-prestige__time').text());
      var saved = (Lampa.Storage.get('uas_choice', {})['tmdb:671'] || {}).source;
      check('нове джерело збережено для картки', saved === 'uafilm', saved);
      var players = log.players.length;
      first.trigger('hover:enter');
      return waitFor(function () {
        return log.players.length > players ? log.players[log.players.length - 1] : null;
      }, 90000).then(function (file) {
        check('натискання фільму → Lampa.Player.play з m3u8', /\.m3u8/i.test(file.url), short(file.url));
        check('timeline фільму з тим самим хешем', file.timeline && first.find('.time-line').attr('data-hash') === file.timeline.hash);
        var hist = html.find('.online-prestige-watched__body').text();
        check('рядок історії: «Продовжити: фільм»', hist.indexOf('Продовжити: фільм') >= 0, hist);
      }, function (e) {
        check('натискання фільму → Lampa.Player.play з m3u8', false, e.message + '; noty: ' + log.noty.slice(-2).join(' | '));
      });
    }, function (e) {
      check('UAFilm завершив пошук', false, e.message + '; ' + emptyBox(html).text().replace(/\s+/g, ' ').slice(0, 160));
    });
  }).then(function () {
    log.controller.length = 0;
    Lampa.Controller.items.content.back();
    check('«назад» у списку закриває компонент (Activity.backward)', log.controller.indexOf('backward') >= 0);
    view.comp.destroy();
    check('destroy прибирає розмітку', !$('.uas_online').length);
  });
}

/* ---------- Фільм AnimeON: «Форма голосу» (у Ashdi/Moon єдина «серія» має номер 0) ----------
   Озвучка «Студія Качур» має Ashdi, Fenix і Moon; список фільму береться з fromStart,
   тож картка з'являється й грає і в браузері (Moon першим), і на Android (Ashdi першим). */
function testAnimeonFilm(android) {
  var label = android ? 'Android' : 'браузер';
  console.log('--- Фільм AnimeON «Форма голосу» (' + label + ')');
  var realIs = Lampa.Platform.is;
  if (android) {
    Lampa.Platform.is = function (p) {
      return p === 'android';
    };
  }
  function restore() {
    Lampa.Platform.is = realIs;
  }
  var movie = { id: 378064, title: 'Форма голосу', original_title: '映画 聲の形', release_date: '2016-09-17', runtime: 130, source: 'tmdb' };
  var all = Lampa.Storage.get('uas_choice', {});
  all['tmdb:378064'] = { source: 'animeon', ts: Date.now(), by: { animeon: { voice: 'Студія Качур', player: '' } } };
  Lampa.Storage.set('uas_choice', all);
  var view = open(movie);
  var html = view.html;
  var first = null;
  return waitFor(function () {
    return settled(view);
  }, 120000).then(function () {
    var list = cards(html);
    check('фільм AnimeON (' + label + '): відкрито AnimeON, картки озвучок', html.find('.filter--sort > div').text() === 'AnimeON' && list.length > 0, list.length + ' шт.: ' + list.toArray().map(function (n) { return $(n).find('.online-prestige__info').text(); }).join(' | ').slice(0, 160));
    if (!list.length) throw new Error(emptyBox(html).text().replace(/\s+/g, ' ').slice(0, 160));
    first = list.eq(0);
    check('фільм AnimeON (' + label + '): картка — назва фільму, без номера серії', first.find('.online-prestige__title').text().indexOf('Форма голосу') >= 0 && !first.find('.online-prestige__episode-number').length, first.find('.online-prestige__title').text() + ' · ' + first.find('.online-prestige__info').text());
    return clickAndWait(first);
  }).then(function (file) {
    check('фільм AnimeON (' + label + '): Lampa.Player.play з m3u8', /\.m3u8/i.test(file.url), short(file.url));
    if (android) check('фільм AnimeON (Android): Ashdi першим і напряму', /^https:\/\/([a-z0-9-]+\.)*ashdi\.vip\/.*\.m3u8/i.test(file.url), short(file.url));
    else check('фільм AnimeON (браузер): Moon першим, напряму', /^https:\/\/[^\/]*moon(anime|cdn)\./i.test(file.url), short(file.url));
    check('фільм AnimeON (' + label + '): назва в плеєрі без «Серія 0»', file.title.indexOf('Серія 0') < 0, file.title);
    check('фільм AnimeON (' + label + '): timeline з тим самим хешем, що й у картки', file.timeline && first.find('.time-line').attr('data-hash') === file.timeline.hash);
  }).then(function () {
    restore();
    view.comp.destroy();
  }, function (e) {
    check('фільм AnimeON (' + label + '): сценарій', false, e.message + '; noty: ' + log.noty.slice(-2).join(' | '));
    restore();
    view.comp.destroy();
  });
}

/* ---------- Замір часу: від відкриття компонента до відмальованого списку ---------- */

function timeOpen(label, movie, saved) {
  var choice = Lampa.Storage.get('uas_choice', {});
  var key = (movie.source || 'tmdb') + ':' + movie.id;
  if (saved) choice[key] = { source: saved, ts: Date.now() };
  else delete choice[key];
  Lampa.Storage.set('uas_choice', choice);
  var t0 = Date.now();
  var view = open(movie);
  return waitFor(function () {
    return settled(view);
  }, 120000).then(function () {
    var ms = Date.now() - t0;
    var n = cards(view.html).length;
    console.log('TIME  ' + MODE + ' · ' + label + ' · ' + ms + ' мс · карток ' + n + ' · ' + view.html.find('.filter--sort > div').text());
    view.comp.destroy();
    return ms;
  }, function (e) {
    console.log('TIME  ' + MODE + ' · ' + label + ' · не дочекалися: ' + e.message);
    view.comp.destroy();
  });
}

function bench() {
  var op = { id: 37854, name: 'Ван Піс', original_name: 'One Piece', first_air_date: '1999-10-20', number_of_seasons: 22, source: 'tmdb' };
  var hp = { id: 671, title: 'Гаррі Поттер і філософський камінь', original_title: 'Harry Potter and the Philosopher\'s Stone', release_date: '2001-11-16', runtime: 152, source: 'tmdb' };
  return timeOpen('Ван Піс (холодний)', op).then(function () {
    return timeOpen('Гаррі Поттер, UAFilm (холодний)', hp, 'uafilm');
  }).then(function () {
    return timeOpen('Ван Піс (теплий)', op);
  }).then(function () {
    return timeOpen('Гаррі Поттер, UAFilm (теплий)', hp, 'uafilm');
  });
}

testBoot();
testButton();
setupMode().then(function () {
  if (process.env.UAS_BENCH) return bench();
  if (process.env.UAS_ONLY === 'film') return testAnimeonFilm(false).then(function () { return testAnimeonFilm(true); });
  return testOnePiece().then(testAndroid).then(testHarryPotter).then(function () {
    return testAnimeonFilm(false);
  }).then(function () {
    return testAnimeonFilm(true);
  }).then(checkMode);
}).then(function () {
  stopServer();
  console.log(failed ? 'FAIL: ' + failed : 'PASS: усе');
  process.exit(failed ? 1 : 0);
}, function (e) {
  stopServer();
  console.log('FAIL  ' + (e && e.stack || e));
  process.exit(1);
});
