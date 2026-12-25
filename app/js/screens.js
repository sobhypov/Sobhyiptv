/* The app's screens. Each screen: { title, icon, mount(root, params), back(), key(e), unmount() } */
var Screens = {};

function h(html) {
  var d = document.createElement('div');
  d.innerHTML = html.trim();
  return d.firstChild;
}

function channelRow(ch) {
  var fav = Store.isFav(ch.key) ? '<span class="tag">★</span>' : '';
  return '<span class="num">' + U.esc(ch.num || '') + '</span>' + U.chLogo(ch.logo, ch.name, 'lg') + '<span class="nm">' + U.esc(ch.name) + '</span>' + fav;
}

function simpleRow(it) {
  return '<span class="nm">' + U.esc(it.name) + (it.isNew ? ' <span class="cat-new">جديد</span>' : '') + '</span>' + (it.count != null ? '<span class="num" style="text-align:left">' + it.count + '</span>' : '');
}

function noSubPanel(root, text) {
  root.innerHTML = '';
  var box = h('<div class="panel" style="max-width:1100px;margin:60px auto;text-align:center"><h2>' + U.esc(text) + '</h2>' +
    '<p class="muted" style="line-height:1.8;margin-bottom:26px">تقدر تكتب بيانات اشتراكك (Xtream أو رابط M3U) من الإعدادات.</p></div>');
  var btn = h('<div class="row btn" data-autofocus>ضيف اشتراكك</div>');
  Nav.make(btn, function () { App.go('account'); });
  box.appendChild(btn);
  root.appendChild(box);
}

function epgHtml(list) {
  if (!list || !list.length) return '';
  return list.slice(0, 3).map(function (e, i) {
    return '<div class="epg-row"><span class="et">' + U.time(e.start) + '</span>' + (i === 0 ? '<b>' : '') + U.esc(e.title) + (i === 0 ? '</b>' : '') + '</div>';
  }).join('');
}

/* ---------- Generic 3-column browser (categories | items | info) ---------- */
function threeCols(root, o) {
  root.innerHTML = '';
  var wrap = h('<div class="cols">' +
    '<div class="col" style="width:' + (o.catWidth || 430) + 'px"><div class="col-title"><span>' + U.esc(o.catTitle) + '</span></div><div class="cats" style="flex:1;display:flex"></div></div>' +
    '<div class="col" style="flex:1"><div class="col-title"><span class="items-title">' + U.esc(o.itemTitle) + '</span><span class="small">' + (o.hint || '') + '</span></div><div class="items" style="flex:1;display:flex"></div></div>' +
    '<div class="col info panel"></div></div>');
  root.appendChild(wrap);
  var catEl = h('<div data-autofocus></div>'); U.$('.cats', wrap).appendChild(catEl);
  var itemEl = h('<div></div>'); U.$('.items', wrap).appendChild(itemEl);
  catEl.style.flex = itemEl.style.flex = '1';
  return {
    wrap: wrap,
    info: U.$('.info', wrap),
    itemsTitle: U.$('.items-title', wrap),
    cats: new VList(catEl, { render: o.catRender || simpleRow, onFocusItem: o.onCat, onSelect: function (c) { if (o.onCatSelect && o.onCatSelect(c)) return; Nav.focus(itemEl); }, rowH: 70, empty: o.catEmpty }),
    items: new VList(itemEl, { render: o.itemRender || channelRow, onFocusItem: o.onItem, onSelect: o.onSelect, rowH: o.itemRowH || 74, empty: o.itemEmpty || 'اختار تصنيف' })
  };
}

function channelInfo(info, ch, onPlay) {
  if (!ch) { info.innerHTML = ''; info._ch = null; return; }
  info._ch = ch;
  ch.logo = Logos.get(ch.name) || ch.logo;
  info.innerHTML = '<div class="ci-head">' + (ch.logo ? '<img class="ci-logo" src="' + U.esc(Logos.src(ch.logo)) + '" onerror="this.style.display=\'none\'">' : '') +
    '<div><div class="iname">' + U.esc(ch.name) + '</div><div class="imeta">' + U.esc(ch.group || '') + (ch.num ? ' · قناة ' + U.esc(ch.num) : '') +
    (ch.hasArchive ? ' · <span class="archive">' + ICONS.icon('history') + ' فيها إعادة</span>' : '') + '</div></div></div>' +
    '<div class="col-title"><span>دليل البرامج</span><span class="small">' + (ch.hasArchive ? 'OK على برنامج فات = إعادة' : '') + '</span></div><div class="ci-epg"></div>' +
    '<div class="hint">OK على برنامج قادم للتذكير · <span class="key y">أصفر</span> مفضلة · <span class="key g">أخضر</span> بحث</div>';
  var box = U.$('.ci-epg', info);
  var external = ch.tvgId && Store.get('xmltv');
  if (!external && !(ch.streamId && ch.src === 'sub' && IPTV.isXtream())) { box.innerHTML = '<div class="vempty small">مفيش دليل برامج للقناة دي.</div>'; return; }
  var el = h('<div class="epg-list"></div>');
  box.appendChild(el);
  var list = new VList(el, { rowH: 70, focusDelay: 0, empty: 'جاري تحميل الدليل…',
    render: function (e) {
      var tag = e.now ? '<span class="ep-now">الآن</span>' : e.past ? (ch.hasArchive && e.archive ? '<span class="ep-re">' + ICONS.icon('history') + ' إعادة</span>' : '') : '';
      return '<span class="et">' + U.esc(TVTools.time(e.start)) + '</span><span class="nm' + (e.past ? ' past' : '') + '">' + U.esc(e.title) + '</span>' + tag;
    },
    onSelect: function (e) {
      if (+e.start > Date.now()) return TVTools.remind(ch, e);
      if (e.now || !e.past || e.match) { if (onPlay) onPlay(ch); else Player.play(ch, { kind: 'live' }); return; }
      if (!(ch.hasArchive && e.archive)) { U.toast('البرنامج ده مش متاح للإعادة'); return; }
      Player.play({ name: ch.name + ' · ' + e.title, logo: ch.logo, key: 'cu:' + ch.streamId + ':' + e.startRaw, streamId: ch.streamId, group: ch.group,
        catchup: { start: e.start, startRaw: e.startRaw, minutes: e.minutes } }, { kind: 'catchup', onClose: function () { Nav.focus(el); } });
    }
  });
  (external ? TVTools.xml(ch.tvgId) : ch.hasArchive ? IPTV.fullEpg(ch.streamId) : IPTV.shortEpg(ch.streamId).then(function (l) {
    var now = Date.now();
    if (!l.length) {
      // Some providers send nothing in the short guide but fill the full one.
      return IPTV.fullEpg(ch.streamId).then(function (f) { return f.filter(function (e) { return !e.past || e.now; }).slice(0, 8); });
    }
    return l.map(function (e) { e.now = e.start <= now && e.end >= now; e.past = e.end < now; return e; });
  })).then(function (items) {
    if (items.length || !/sport|bein|ssc|alkass|al kass|on time|ontime|ad sport|abu dhabi|nile sport|رياض|كور|الكاس/i.test(ch.name) || typeof Matches === 'undefined') return items;
    // The provider has no guide for this sports channel: show today's matches instead.
    return Matches.load(new Date()).then(function (games) {
      var brand = /bein/i.test(ch.name) ? /bein/i : /ssc/i.test(ch.name) ? /ssc/i : /kass|الكاس/i.test(ch.name) ? /kass/i : /ad sport|abu dhabi/i.test(ch.name) ? /abu dhabi|ad sport/i : null;
      var onIt = brand ? games.filter(function (g) { return brand.test(g.tv || ''); }) : [];
      var pickList = (onIt.length ? onIt : games).slice().sort(function (x, y) { return x.date - y.date; }).slice(0, 12);
      if (pickList.length) U.$('.col-title .small', info).textContent = onIt.length ? 'مفيش دليل من الاشتراك · ماتشات النهارده على ' + (brand.source === 'bein' ? 'beIN' : 'القناة') : 'مفيش دليل من الاشتراك · ماتشات النهارده';
      return pickList.map(function (g) {
        return { title: g.home.name + ' × ' + g.away.name + (!Store.get('hideScores') && g.state !== 'pre' && g.home.score !== '' ? ' (' + g.home.score + '-' + g.away.score + ')' : '') + ' · ' + g.leagueName,
          start: g.date, now: g.state === 'in', past: g.state === 'post', match: true };
      });
    }, function () { return items; });
  }).then(function (items) {
    if (info._ch !== ch) return;
    var nowIdx = 0;
    items.forEach(function (e, i) { if (e.now) nowIdx = i; });
    list.opts.empty = 'القناة دي مفيهاش دليل برامج من الاشتراك.';
    list.setItems(items, nowIdx);
  });
}

function searchDialog(title, onDone) {
  var f = App.field('اكتب جزء من الاسم', '', 'text');
  App.modal({
    title: title,
    body: [f.el],
    actions: [
      { label: 'بحث', primary: true, fn: function () { var q = f.input.value.trim(); App.closeModal(); if (q) onDone(q); } },
      { label: 'إلغاء', fn: function () { App.closeModal(); } }
    ],
    focus: f.el
  });
}

function filterByName(list, q) {
  var n = U.normalize(q);
  return list.filter(function (c) { return U.normalize(c.name).indexOf(n) >= 0; });
}

/* Builds a channel browser screen over a loader of { cats, channelsIn(catId) }. */
function channelBrowser(cfg) {
  var ui, data, curList = [];
  return {
    title: cfg.title, nav: cfg.nav, icon: cfg.icon,
    mount: function (root) {
      if (cfg.needsSub && !IPTV.hasSub()) return noSubPanel(root, 'لسه مفيش اشتراك');
      ui = threeCols(root, {
        catTitle: cfg.catTitle || 'التصنيفات', itemTitle: 'القنوات',
        onCat: function (cat) {
          ui.itemsTitle.textContent = cat.name;
          if (cat.locked) { curList = []; ui.items.opts.empty = 'التصنيفات دي مقفولة. اضغط OK واكتب الرمز.'; ui.items.setItems([]); channelInfo(ui.info, null); return; }
          ui.items.opts.empty = cfg.itemEmpty || 'اختار تصنيف';
          var p = cat.id === '__recent' ? Promise.resolve(History.recentChannels()) : cfg.channelsIn(data, cat);
          p.then(function (list) {
            if (ui.cats.current() !== cat) return;
            curList = list;
            ui.items.setItems(list, 0);
            if (!list.length) channelInfo(ui.info, null);
          }, function (e) {
            ui.items.setItems([]);
            ui.info.innerHTML = '<div class="iname">تعذّر التحميل</div><div class="imeta">' + U.esc(e.message) + '</div>';
          });
        },
        onItem: function (ch) { channelInfo(ui.info, ch, function (c) { var i = curList.indexOf(c); playCh(c, i < 0 ? 0 : i); }); },
        onSelect: function (ch, idx) { playCh(ch, idx); },
        onCatSelect: function (cat) {
          if (!cat.locked) return false;
          Parental.ask(function () { App.go(App.current()); });
          return true;
        },
        itemEmpty: cfg.itemEmpty
      });
      function playCh(ch, idx) {
        Player.play(ch, { list: curList, index: idx, kind: 'live', onClose: function (i) { ui.items.setItems(curList, i); Nav.focus(ui.items.el); } });
      }
      U.loading(true, cfg.loadingText || 'جاري تحميل القنوات…');
      cfg.load().then(function (d) {
        data = d;
        var cats = Parental.filter(d.cats);
        if (cfg.recent && History.recentChannels().length) cats = [{ id: '__recent', name: 'شاهدت مؤخراً', count: History.recentChannels().length }].concat(cats);
        ui.cats.setItems(cats, 0);
        Nav.focus(ui.cats.el);
      }, function (e) {
        ui.cats.setItems([]);
        ui.info.innerHTML = '<div class="iname">تعذّر التحميل</div><div class="imeta">' + U.esc(e.message) + '</div><div class="hint">راجع بيانات الاشتراك في الإعدادات أو جرّب تاني.</div>';
      }).then(function () { U.loading(false); });
    },
    key: function (e) {
      if (!ui) return false;
      var cur = Nav.current();
      if (e.keyCode === KEY.YELLOW && cur === ui.items.el && ui.items.current()) {
        var ch = ui.items.current();
        U.toast(Store.toggleFav(ch) ? 'اتضافت للمفضلة ★' : 'اتشالت من المفضلة');
        ui.items.draw();
        return true;
      }
      if (e.keyCode === KEY.GREEN && data) {
        searchDialog('بحث في القنوات', function (q) {
          cfg.allChannels(data).then(function (all) {
            curList = filterByName(all, q);
            ui.itemsTitle.textContent = 'نتايج البحث: ' + q;
            ui.items.setItems(curList, 0);
            Nav.focus(ui.items.el);
            if (!curList.length) U.toast('مفيش قنوات بالاسم ده');
          });
        });
        return true;
      }
      return false;
    },
    back: function () {
      if (ui && Nav.current() === ui.items.el) { Nav.focus(ui.cats.el); return true; }
      return false;
    }
  };
}

Screens.live = channelBrowser({
  title: 'القنوات المباشرة', nav: 'قنواتي', icon: 'tv', needsSub: true, recent: true,
  load: function () { return IPTV.loadLive(); },
  channelsIn: function (live, cat) { return Promise.resolve(IPTV.channelsIn(live, cat.id)); },
  allChannels: function (live) { return Promise.resolve(live.channels); }
});

Screens.free = channelBrowser({
  title: 'القنوات المجانية', nav: 'قنوات مجانية', icon: 'antenna', catTitle: 'القوائم', loadingText: 'جاري التجهيز…',
  itemEmpty: 'القنوات المجانية دي من قوائم عامة، وبعضها ممكن يكون واقف.',
  load: function () {
    var on = Store.get('freeLists');
    var cats = FREE_LISTS.filter(function (l) { return on.indexOf(l.id) >= 0; }).map(function (l) { return { id: l.id, name: l.name }; });
    return Promise.resolve({ cats: cats });
  },
  channelsIn: function (d, cat) {
    U.loading(true, 'جاري تحميل ' + cat.name + '…');
    return IPTV.loadFree(cat.id).then(function (l) { U.loading(false); return l; }, function (e) { U.loading(false); throw e; });
  },
  allChannels: function (d) {
    var lists = d.cats.map(function (c) { return IPTV.free[c.id] || []; });
    return Promise.resolve([].concat.apply([], lists));
  }
});

/* ---------- Favorites ---------- */
Screens.favorites = {
  title: 'المفضلة', icon: 'star',
  mount: function (root) {
    var self = this;
    root.innerHTML = '';
    var wrap = h('<div class="cols"><div class="col" style="flex:1"><div class="col-title"><span>قنواتك المفضلة</span><span class="small"><span class="key y">أصفر</span> شيل من المفضلة</span></div><div class="fl" style="flex:1;display:flex"></div></div><div class="col info panel"></div></div>');
    root.appendChild(wrap);
    var el = h('<div style="flex:1" data-autofocus></div>');
    U.$('.fl', wrap).appendChild(el);
    var info = U.$('.info', wrap);
    self.list = new VList(el, {
      render: channelRow, empty: 'لسه مفيش قنوات في المفضلة. اضغط الزرار الأصفر على أي قناة عشان تضيفها.',
      onFocusItem: function (ch) { channelInfo(info, ch); },
      onSelect: function (ch, idx) {
        var favs = Store.get('favorites');
        Player.play(ch, { list: favs, index: idx, kind: 'live', onClose: function (i) { self.list.setItems(Store.get('favorites'), i); Nav.focus(el); } });
      }
    });
    self.list.setItems(Store.get('favorites'));
  },
  key: function (e) {
    if (e.keyCode === KEY.YELLOW && this.list && this.list.current()) {
      Store.toggleFav(this.list.current());
      this.list.setItems(Store.get('favorites'), this.list.index);
      U.toast('اتشالت من المفضلة');
      return true;
    }
    return false;
  }
};

/* ---------- Matches ---------- */
Screens.matches = {
  title: 'الماتشات', icon: 'ball',
  mount: function (root) {
    var self = this;
    self.day = self.day == null ? 0 : self.day;
    root.innerHTML = '';
    var wrap = h('<div style="height:100%"><div class="tabs"></div><div class="matches-wrap"><div class="matches-scroll"><div class="mlist"></div></div></div></div>');
    root.appendChild(wrap);
    self.list = U.$('.mlist', wrap);
    Nav.scroller(U.$('.matches-scroll', wrap), self.list);
    var tabs = U.$('.tabs', wrap);
    var labels = [{ d: -1, t: 'امبارح' }, { d: 0, t: 'النهارده' }, { d: 1, t: 'بكرة' }, { d: 2, t: 'بعد بكرة' }];
    labels.forEach(function (l) {
      var t = h('<div class="tab' + (l.d === self.day ? ' active' : '') + '"' + (l.d === self.day ? ' data-autofocus' : '') + '>' + l.t + '</div>');
      Nav.make(t, function () {
        self.day = l.d;
        U.$$('.tab', tabs).forEach(function (x) { x.classList.remove('active'); });
        t.classList.add('active');
        self.render(true);
      });
      tabs.appendChild(t);
    });
    var r = h('<div class="tab">' + ICONS.icon('refresh') + ' تحديث</div>');
    Nav.make(r, function () { self.render(true); });
    tabs.appendChild(r);
    self.render(false);
    self.timer = setInterval(function () { if (self.day === 0 && !Player.isOpen()) self.render(true, true); }, 60000);
  },
  render: function (force, quiet) {
    var self = this;
    var day = new Date(Date.now() + self.day * 86400000);
    if (!quiet) self.list.innerHTML = '<div class="muted" style="padding:30px">جاري تحميل ماتشات ' + U.esc(U.dateLong(day)) + '…</div>';
    Matches.load(day, force).then(function (list) {
      if (!self.list.isConnected) return;
      var focusedId = Nav.current() && Nav.current().getAttribute('data-mid');
      if (!list.length) {
        self.list.innerHTML = '<div class="panel muted" style="margin-top:10px">مفيش ماتشات في اليوم ده في الدوريات اللي اخترتها. تقدر تختار دوريات أكتر من الإعدادات.</div>';
        return;
      }
      var html = '', lastLeague = null;
      list.forEach(function (m) {
        if (m.league !== lastLeague) {
          if (lastLeague !== null) html += '</div>';
          html += '<div class="league"><div class="league-h">' + U.img(m.leagueLogo, '') + U.esc(m.leagueName) + '</div>';
          lastLeague = m.league;
        }
        var mid = m.state === 'pre' || Store.get('hideScores') ? '<div class="score" style="font-size:34px">' + U.esc(U.time(m.date)) + '</div>' : '<div class="score">' + U.esc(m.away.score) + ' - ' + U.esc(m.home.score) + '</div>';
        html += '<div class="match' + (m.state === 'in' ? ' live' : '') + '" data-mid="' + U.esc(m.id) + '">' +
          '<div class="team">' + U.logo(m.home.logo, m.home.name, 'mt-lg') + '<span>' + U.esc(m.home.name) + '</span>' + (Follow.isTeam(m.home.id) ? '<i class="fbell">' + ICONS.icon('bell') + '</i>' : '') + '</div>' +
          '<div class="mid">' + mid + '<div class="st">' + U.esc(m.state === 'pre' ? (m.tv || 'لسه مبدأتش') : Matches.statusText(m)) + '</div></div>' +
          '<div class="team away">' + U.logo(m.away.logo, m.away.name, 'mt-lg') + '<span>' + U.esc(m.away.name) + '</span>' + (Follow.isTeam(m.away.id) ? '<i class="fbell">' + ICONS.icon('bell') + '</i>' : '') + '</div></div>';
      });
      html += '</div>';
      self.list.innerHTML = html;
      U.$$('.match', self.list).forEach(function (el) {
        var m = list.filter(function (x) { return x.id === el.getAttribute('data-mid'); })[0];
        Nav.make(el, function () { Follow.menu(m, function () { self.render(false, true); }); });
        if (Follow.isMatch(m.id)) el.classList.add('followed');
        el.classList.add('no-scale');
        if (focusedId && focusedId === m.id) Nav.focus(el);
      });
    }).catch(function () {
      if (!quiet) self.list.innerHTML = '<div class="panel muted">تعذّر تحميل الماتشات. اتأكد إن النت شغال واضغط تحديث.</div>';
    });
  },
  unmount: function () { clearInterval(this.timer); }
};

/* ---------- News ---------- */
Screens.news = {
  title: 'الأخبار', icon: 'news',
  mount: function (root) {
    var self = this;
    root.innerHTML = '';
    var wrap = h('<div style="height:100%;display:flex;flex-direction:column"><div class="tabs"></div><div class="cols" style="flex:1;min-height:0"><div class="col" style="flex:1"><div class="nl" style="flex:1;display:flex"></div></div><div class="col info panel news-detail"></div></div></div>');
    root.appendChild(wrap);
    var detail = U.$('.news-detail', wrap);
    var el = h('<div style="flex:1"></div>');
    U.$('.nl', wrap).appendChild(el);
    var list = new VList(el, {
      rowH: 84,
      render: function (n) { return '<span class="nm">' + U.esc(n.title) + '</span><span class="num" style="width:auto;font-size:20px">' + U.esc(News.ago(n.date)) + '</span>'; },
      onFocusItem: function (n) {
        detail.innerHTML = (n.img ? '<img src="' + U.esc(n.img) + '" onerror="this.style.display=\'none\'">' : '') +
          '<div class="ntitle">' + U.esc(n.title) + '</div><div class="imeta">' + U.esc(n.source) + (n.date ? ' · ' + U.esc(U.time(n.date)) + ' · ' + U.esc(News.ago(n.date)) : '') + '</div>' +
          '<div class="ndesc">' + U.esc(n.desc) + '</div>';
      },
      empty: 'جاري تحميل الأخبار…',
      focusDelay: 120
    });
    var tabs = U.$('.tabs', wrap);
    var feeds = [{ name: 'الكل', all: true }].concat(Store.get('feeds'));
    feeds.forEach(function (f, i) {
      var t = h('<div class="tab' + (i === 0 ? ' active' : '') + '"' + (i === 0 ? ' data-autofocus' : '') + '>' + U.esc(f.name) + '</div>');
      var open = function () {
        U.$$('.tab', tabs).forEach(function (x) { x.classList.remove('active'); });
        t.classList.add('active');
        list.opts.empty = 'جاري تحميل الأخبار…';
        list.setItems([]);
        detail.innerHTML = '';
        var p = f.all ? News.loadAll() : News.load(f);
        p.then(function (items) {
          list.opts.empty = 'مفيش أخبار دلوقتي من المصدر ده.';
          list.setItems(items, 0);
        }, function (e) {
          list.opts.empty = 'تعذّر تحميل ' + f.name + ': ' + e.message + '. تقدر تغيّر الرابط من الإعدادات.';
          list.setItems([]);
        });
      };
      Nav.make(t, function () { open(); Nav.focus(el); });
      t._open = open;
      tabs.appendChild(t);
    });
    U.$('.tab', tabs)._open();
    self.list = list;
  },
  back: function () {
    if (this.list && Nav.current() === this.list.el) { var t = U.$('.tab.active'); if (t) { Nav.focus(t); return true; } }
    return false;
  }
};
