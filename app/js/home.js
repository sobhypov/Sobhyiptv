/* Home: slideshow of what's new + rows of cards. The layout follows the chosen theme. */
function within(p, ms, fallback) {
  return new Promise(function (resolve) {
    var t = setTimeout(function () { resolve(fallback); }, ms);
    p.then(function (v) { clearTimeout(t); resolve(v); }, function () { clearTimeout(t); resolve(fallback); });
  });
}

Screens.home = {
  title: 'الرئيسية', icon: 'home',

  mount: function (root) {
    var self = this;
    var theme = Theme.current();
    self.theme = theme;
    root.innerHTML = '';
    var outer = h('<div class="home2"><div class="home-inner"></div></div>');
    root.appendChild(outer);
    var inner = U.$('.home-inner', outer);
    Nav.scroller(outer, inner);
    self.hero = new Hero(inner, { variant: theme.hero === 'matches' ? 'card' : theme.hero, stage: theme.hero === 'full', interval: theme.id === 'calm' ? 11000 : 8000 });
    self.hero.btn1._onFocus = function () { self.hero.resume(); };
    self.rails = new Rails(inner, { inline: true });
    self.hero.setSlides([self.placeholderSlide()]);
    self.load(false);
    self.timer = setInterval(function () { if (!Player.isOpen()) self.refreshHero(); }, 30 * 60 * 1000);
  },

  unmount: function () {
    clearInterval(this.timer);
    if (this.hero) this.hero.destroy();
  },

  placeholderSlide: function () {
    if (!IPTV.hasSub()) return this.welcomeSlide();
    return { kicker: 'Grinta IPTV', title: 'بجهّز الجديد على اشتراكك…', plot: 'أحدث الأفلام والمسلسلات وماتشات النهارده هتظهر هنا خلال ثواني.' };
  },

  welcomeSlide: function () {
    return {
      kicker: 'أهلاً بيك',
      title: 'Grinta IPTV: كل التليفزيون في مكان واحد',
      plot: 'ضيف اشتراك IPTV بتاعك (Xtream أو M3U) وهتلاقي هنا أحدث الأفلام والمسلسلات، ومعاها الماتشات والأخبار والقنوات المجانية.',
      primary: { label: 'ضيف اشتراكك', fn: function () { App.go('account'); } },
      secondary: { label: 'القنوات المجانية', fn: function () { App.go('free'); } }
    };
  },

  mediaSlide: function (it) {
    var self = this;
    var series = it.type === 'series';
    var c = Ratings.clean(it.name);
    var slide = {
      item: it,
      kicker: '<span class="h-tag">' + (series ? 'مسلسل' : 'فيلم') + '</span>' + (it.added ? '<span class="h-ago">أضيف ' + U.esc(News.ago(new Date(it.added * 1000))) + '</span>' : ''),
      title: c.title || it.name,
      meta: Ratings.chips({}, it.rating) + (c.year || it.year ? '<span class="chip plain">' + U.esc(c.year || String(it.year).slice(0, 4)) + '</span>' : ''),
      plot: it.plot || '',
      bg: it.backdrop || it.logo || '',
      bgPos: it.backdrop ? 'center 25%' : 'center 30%',
      poster: it.backdrop ? '' : it.logo,
      primary: { label: series ? 'افتح المسلسل' : 'شاهد الآن', fn: function () { Catalog.play(it, function () { Nav.focus(self.hero.btn1); }); } },
      secondary: { label: series ? 'كل المسلسلات' : 'كل الأفلام', fn: function () { App.go(series ? 'series' : 'vod'); } },
      onShow: function (s, hero) {
        if (s.loaded) return;
        s.loaded = true;
        Catalog.details(it).then(function (d) {
          var chips = Ratings.chips(d.ratings, d.rating);
          var extra = [d.year, d.genre, d.duration].filter(Boolean).map(function (x) { return '<span class="chip plain">' + U.esc(String(x).split(',').slice(0, 2).join('،')) + '</span>'; }).join('');
          s.meta = chips + extra;
          if (d.plot) s.plot = d.plot;
          if (d.backdrop) { s.bg = d.backdrop; s.bgPos = 'center 25%'; s.poster = ''; }
          hero.refresh(s);
        });
      }
    };
    return slide;
  },

  matchSlide: function (m) {
    var mid = m.state === 'pre'
      ? '<div class="hm-time">' + U.esc(U.time(m.date)) + '</div><div class="hm-st">لسه مبدأتش</div>'
      : Store.get('hideScores') ? '<div class="hm-score">×</div>' : '<div class="hm-score">' + U.esc(m.away.score) + ' <i>-</i> ' + U.esc(m.home.score) + '</div><div class="hm-st' + (m.state === 'in' ? ' live' : '') + '">' + U.esc(Matches.statusText(m)) + '</div>';
    return {
      html: '<div class="h-kicker"><span class="h-tag">' + U.esc(m.leagueName) + '</span>' + (m.state === 'in' ? '<span class="h-live">مباشر</span>' : '') + '</div>' +
        '<div class="h-match"><div class="hmt">' + U.logo(m.home.logo, m.home.name, 'hm-lg') + '<span>' + U.esc(m.home.name) + '</span></div><div class="hm-mid">' + mid + '</div>' +
        '<div class="hmt">' + U.logo(m.away.logo, m.away.name, 'hm-lg') + '<span>' + U.esc(m.away.name) + '</span></div></div>' +
        (m.tv ? '<div class="h-plot">القنوات: ' + U.esc(m.tv) + '</div>' : ''),
      bg: '',
      primary: { label: 'كل الماتشات', fn: function () { App.go('matches'); } },
      secondary: { label: 'القنوات', fn: function () { App.go('live'); } }
    };
  },

  newsSlide: function (n) {
    return {
      kicker: '<span class="h-tag">آخر الأخبار</span><span class="h-ago">' + U.esc(n.source + ' · ' + News.ago(n.date)) + '</span>',
      title: n.title, plot: n.desc, bg: n.img || '',
      primary: { label: 'الأخبار', fn: function () { App.go('news'); } }
    };
  },

  /* The last home screen is kept on the TV, so the app opens on it at once and then refreshes. */
  readLast: function () {
    try {
      var raw = localStorage.getItem('sobhy_home_last' + (Store.get('viewer') || ''));
      if (!raw) return null;
      var d = JSON.parse(raw, function (k, v) { return typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(v) ? new Date(v) : v; });
      if (!d || Date.now() - d.at > 3 * 86400000) return null;
      // Matches and news from an old visit would mislead; keep only the slow parts.
      d.data.matches = []; d.data.onnow = []; if (Date.now() - d.at > 3 * 3600000) d.data.news = [];
      return d.data;
    } catch (e) { return null; }
  },
  saveLast: function (data) {
    try { localStorage.setItem('sobhy_home_last' + (Store.get('viewer') || ''), JSON.stringify({ at: Date.now(), data: data })); } catch (e) { /* full */ }
  },
  // Rebuilding moves the focus, so do it only while the viewer is still at the top.
  canRebuild: function () {
    var c = Nav.current();
    return !c || !c.isConnected || c.classList.contains('nav-item') || (this.hero && this.hero.el.contains(c));
  },

  load: function (force) {
    var self = this;
    var today = new Date();
    var start = force ? null : (self.data || self.readLast());
    if (start) {
      self.data = start;
      self.hero.setSlides(self.buildSlides());
      self.buildRails();
    }
    var shown = !!start;
    Promise.all([
      Catalog.load(force).catch(function () { return { movies: [], series: [] }; }),
      Matches.load(today).catch(function () { return []; }),
      News.loadAll().catch(function () { return []; }),
      within(Daily.load(), 7000, null),
      within(self.onNow(), 8000, []),
      within(Picks.today(), 9000, [])
    ]).then(function (r) {
      var fresh = { cat: r[0], matches: r[1], news: r[2], daily: r[3], onnow: r[4], picks: r[5] };
      self.saveLast(fresh);
      if (!self.hero || !self.hero.el.isConnected) return;
      self.data = fresh;
      if (!shown || self.canRebuild()) {
        self.hero.setSlides(self.buildSlides());
        self.buildRails();
      }
    });
  },

  /* What's on air now on the favourite channels (Xtream EPG). */
  onNow: function () {
    if (!IPTV.isXtream()) return Promise.resolve([]);
    var favs = Store.get('favorites').filter(function (f) { return f.src === 'sub' && f.streamId; }).slice(0, 12);
    if (!favs.length) favs = History.recentChannels().filter(function (f) { return f.src === 'sub' && f.streamId; }).slice(0, 8);
    return Promise.all(favs.map(function (ch) {
      return IPTV.shortEpg(ch.streamId).then(function (list) {
        var now = Date.now();
        var cur = list.filter(function (e) { return e.start.getTime() <= now && e.end.getTime() > now; })[0];
        var next = list.filter(function (e) { return e.start.getTime() > now; })[0];
        return { ch: ch, now: cur, next: next };
      });
    })).then(function (l) { return l.filter(function (x) { return x.now; }); });
  },

  refreshHero: function () {
    var self = this;
    Catalog.load(true).then(function (cat) {
      if (!self.data || !self.hero.el.isConnected) return;
      self.data.cat = cat;
      self.hero.setSlides(self.buildSlides());
    });
  },

  buildSlides: function () {
    var self = this, d = self.data, t = self.theme;
    var media = [];
    var mv = d.cat.movies.slice(0, 6), sr = d.cat.series.slice(0, 6);
    for (var i = 0; i < 6; i++) { if (mv[i]) media.push(mv[i]); if (sr[i]) media.push(sr[i]); }
    media = media.slice(0, 8).map(function (it) { return self.mediaSlide(it); });
    var matches = Matches.highlights(d.matches, 5).map(function (m) { return self.matchSlide(m); });
    var news = d.news.slice(0, 3).map(function (n) { return self.newsSlide(n); });
    var slides;
    if (t.hero === 'matches') slides = matches.concat(media.slice(0, 4));
    else slides = media.length ? media : matches.slice(0, 3).concat(news.slice(0, 2));
    if (!IPTV.hasSub()) slides.unshift(self.welcomeSlide());
    // The first slide picks up where the viewer stopped.
    var last = History.continueList()[0];
    if (last && IPTV.hasSub()) slides.unshift(self.continueSlide(last));
    if (!slides.length) slides = [self.welcomeSlide()];
    return slides;
  },

  continueSlide: function (it) {
    var self = this;
    var next = it.type === 'nextep';
    var left = it.dur ? Math.max(0, it.dur - it.pos) : 0;
    return {
      item: it,
      kicker: '<span class="h-tag">كمّل المشاهدة</span><span class="h-ago">' + (next ? 'الحلقة الجاية' : 'وقفت عند ' + U.esc(U.dur(it.pos)) + (left ? ' · فاضل ' + U.esc(U.dur(left)) : '')) + '</span>',
      title: (it.series ? it.series.name : Ratings.clean(it.name).title || it.name),
      meta: it.epLabel && !next ? '<span class="chip plain">' + U.esc(it.epLabel) + '</span>' : '',
      plot: next ? 'خلصت الحلقة اللي فاتت. اضغط علشان تبدأ اللي بعدها.' : '',
      bg: it.backdrop || it.logo || '', bgPos: 'center 30%', poster: it.backdrop ? '' : it.logo,
      primary: { label: next ? 'شغّل الحلقة الجاية' : 'كمّل المشاهدة', fn: function () { History.resume(it, function () { App.go('home'); }); } },
      secondary: { label: 'كل اللي بتتفرج عليه', fn: function () { var r = U.$('.rail[data-k="cont"]'); var c = r && U.$('.focusable', r); if (c) Nav.focus(c); } }
    };
  },

  dailyInfo: function (it) {
    var x = it.data;
    if (it.kind === 'prayer' && x.prayer) {
      App.modal({ title: 'مواقيت الصلاة · ' + x.city, html: '<div class="dl-pr" style="margin:10px 0 20px">' + x.prayer.times.map(function (t) {
        var a = t.hm.split(':'); var d = new Date(); d.setHours(Number(a[0]), Number(a[1]), 0, 0);
        return '<span class="' + (x.next && t.id === x.next.id ? 'on' : '') + '" style="font-size:26px;padding:14px 4px"><em>' + U.esc(t.name) + '</em>' + U.esc(U.time(d)) + '</span>';
      }).join('') + '</div><p class="muted">حسب الهيئة المصرية العامة للمساحة. تقدر تغيّر المدينة من الإعدادات.</p>',
        actions: [{ label: 'تمام', primary: true, fn: App.closeModal }, { label: 'غيّر المدينة', fn: function () { App.closeModal(); App.go('settings'); } }] });
      return;
    }
    if (it.kind === 'weather' && x.weather) {
      var w = x.weather;
      App.alert('الطقس في ' + x.city, U.esc(w.temp + '° · ' + w.text) + '<br>العظمى ' + w.max + '° · الصغرى ' + w.min + '°<br>الرطوبة ' + w.hum + '% · الرياح ' + w.wind + ' كم/س');
      return;
    }
    var p = x.prices || {};
    if (it.kind === 'gold') { App.alert('أسعار الدهب للجرام', 'عيار 24: ' + Daily.money(p.g24) + ' ج.م<br>عيار 21: ' + Daily.money(p.g21) + ' ج.م<br>عيار 18: ' + Daily.money(p.g18) + ' ج.م<br><span class="muted">محسوبة من سعر الأونصة العالمي وسعر الدولار، ومن غير مصنعية. سعر محلات الصاغة بيختلف شوية.</span>'); return; }
    App.alert('سعر الدولار', (p.usd ? p.usd.toFixed(2) : '—') + ' جنيه مصري<br><span class="muted">السعر الرسمي من open.er-api.com، بيتحدّث كل نص ساعة.</span>');
  },

  buildRails: function () {
    var self = this, d = self.data, t = self.theme;
    var now = Date.now() / 1000;
    var mark = function (list) { return list.map(function (it) { it.isNew = it.added && now - it.added < 3 * 86400; return it; }); };
    var favs = Store.get('favorites');
    var heroSlides = self.hero.slides;
    var focusMedia = function (it) {
      if (t.hero !== 'full') return;
      var s = heroSlides.filter(function (x) { return x.item === it; })[0] || self.mediaSlide(it);
      self.hero.preview(s);
    };
    var cont = History.continueList();
    var dl = d.daily;
    var dailyItems = dl ? ['prayer', 'weather', 'gold', 'usd'].map(function (k) { return { kind: k, data: dl }; }) : [];
    var recent = History.recentChannels();
    var defs = {
      cont: { key: 'cont', kind: 'media', title: 'كمّل المشاهدة', note: 'من حيث وقفت، والحلقة الجاية', items: cont, render: function (it) {
          var lbl = it.type === 'nextep' ? 'الحلقة الجاية' : 'وقفت عند ' + U.dur(it.pos);
          return Cards.media(it) + '<span class="cont-lbl">' + U.esc(lbl) + '</span><span class="cprog"><i style="width:' + Math.round((it.progress || 0) * 100) + '%"></i></span>'; },
        onSelect: function (it, i, c) { History.resume(it, function () { App.go('home'); }); } },
      recent: { kind: 'channel', title: 'شاهدت مؤخراً', items: recent, render: Cards.channel,
        onSelect: function (ch, i, c) { Player.play(ch, { list: recent, index: i, kind: 'live', onClose: function () { Nav.focus(c); } }); } },
      movies: { kind: 'media', title: 'أفلام أضيفت حديثاً', items: mark(d.cat.movies), render: Cards.media,
        onSelect: function (it, i, c) { Details.open(it, c); }, onFocus: focusMedia },
      series: { kind: 'media', title: 'مسلسلات اتحدّثت مؤخراً', items: mark(d.cat.series), render: Cards.media,
        onSelect: function (it, i, c) { Details.open(it, c); }, onFocus: focusMedia },
      favs: { kind: 'channel', title: 'قنواتك المفضلة', items: favs, render: Cards.channel,
        onSelect: function (ch, i, c) { Player.play(ch, { list: favs, index: i, kind: 'live', onClose: function () { Nav.focus(c); } }); } },
      matches: { kind: 'match', title: 'ماتشات النهارده', note: 'بتتحدّث كل دقيقة', items: Matches.highlights(d.matches, 12), render: Cards.match,
        onSelect: function () { App.go('matches'); } },
      news: { kind: 'news', title: 'عناوين الأخبار', items: d.news.slice(0, 12), render: Cards.news,
        onSelect: function () { App.go('news'); } },
      picks: { kind: 'pick', title: 'ترشيحات الليلة', note: 'بتتغيّر كل يوم على حسب اللي بتحبه', items: d.picks || [], render: Picks.card, onSelect: function (it, i, c) { Details.open(it, c); } },
      daily: { kind: 'daily', title: 'النهارده', items: dailyItems, render: Cards.daily, onSelect: function (it) { self.dailyInfo(it); } },
      onnow: { kind: 'onnow', title: 'دلوقتي على الشاشة', note: 'من قنواتك المفضلة', items: d.onnow || [], render: Cards.onnow,
        onSelect: function (o, i, c) { Player.play(o.ch, { kind: 'live', onClose: function () { Nav.focus(c); } }); } },
      more: { kind: 'shortcut', title: 'استكشف', items: [
        { ic: 'search', name: 'بحث ذكي', sub: 'قنوات وأفلام ومسلسلات', go: 'search' },
        { ic: 'trophy', name: 'المكتبات', sub: 'أكشن · عربي · كوميدي · رعب · وأكتر', go: 'library' },
        { ic: 'table', name: 'جداول الدوريات', sub: 'الترتيب والهدافين', go: 'tables' },
        { ic: 'star', name: 'وضع الأطفال', sub: 'كرتون وقنوات أطفال بس', kids: true },
        { ic: 'radio', name: 'الراديو', sub: 'القرآن الكريم وإذاعات مصر', go: 'radio' },
        { ic: 'tv', name: 'القنوات المباشرة', sub: 'اشتراكك', go: 'live' },
        { ic: 'film', name: 'الأفلام', sub: 'كل التصنيفات', go: 'vod' },
        { ic: 'series', name: 'المسلسلات', sub: 'كل التصنيفات', go: 'series' },
        { ic: 'antenna', name: 'قنوات مجانية', sub: 'iptv-org', go: 'free' },
        { ic: 'ball', name: 'الماتشات', sub: 'امبارح والنهارده وبكرة', go: 'matches' },
        { ic: 'gear', name: 'الإعدادات', sub: 'الاشتراك والثيمات', go: 'settings' }
      ], render: Cards.shortcut, onSelect: function (s) { if (s.kids) Kids.enter(); else App.go(s.go); } }
    };
    var order = t.hero === 'matches' ? ['matches', 'daily', 'onnow', 'picks', 'recent', 'favs', 'cont', 'movies', 'series', 'news', 'more']
      : !IPTV.hasSub() ? ['daily', 'more', 'matches', 'news'] : ['picks', 'daily', 'cont', 'onnow', 'movies', 'series', 'recent', 'favs', 'matches', 'news', 'more'];
    // Something half watched: that row comes first, right under the slideshow.
    if (cont.length) order = ['cont'].concat(order.filter(function (k) { return k !== 'cont'; }));
    var saved = Store.get('watchlist') || [];
    if (saved.length) {
      var ids = Object.create(null);
      saved.forEach(function (key, i) { ids[key] = i; });
      var titles = d.cat.movies.concat(d.cat.series).filter(function (it) {
        return ids[it.type + ':' + it.id] != null && Cloud.allowed(it.type === 'movie' ? 'vod' : 'series');
      });
      if (titles.length) {
        defs.watch = { kind: 'media', title: 'قائمتي', items: titles, render: Cards.media,
          onSelect: function (it, i, c) { Details.open(it, c); }, onFocus: focusMedia };
        order.unshift('watch');
      }
    }
    order.forEach(function (k) { self.rails.add(defs[k]); });
  }
};
