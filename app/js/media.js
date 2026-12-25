/* Movies and series: categories + poster grid, with the focused title's backdrop and ratings on top. */
function mediaBrowser(root, cfg) {
  root.innerHTML = '';
  var wide = Theme.current().card === 'wide';
  var wrap = h('<div class="media-screen">' +
    '<div class="ms-head"><div class="ms-kicker"></div><div class="ms-title"></div><div class="ms-meta"></div><div class="ms-plot"></div></div>' +
    '<div class="ms-body"><div class="col ms-cats"><div class="col-title"><span>' + U.esc(cfg.catTitle) + '</span></div></div>' +
    '<div class="col ms-grid"><div class="col-title"><span class="items-title"></span><span class="small">' + U.esc(cfg.hint || 'OK للتشغيل') + '</span></div></div></div></div>');
  root.appendChild(wrap);
  var stage = U.$$('#stage .st-layer');
  document.documentElement.classList.add('has-stage');
  var layer = 0, currentBg = '';
  function setBg(src) {
    if (src === currentBg) return;
    currentBg = src;
    layer = 1 - layer;
    var on = stage[layer], off = stage[1 - layer];
    on.classList.remove('kb');
    on.style.backgroundImage = src ? 'url("' + src.replace(/"/g, '%22') + '")' : '';
    void on.offsetWidth;
    on.classList.add('show', 'kb');
    off.classList.remove('show');
  }
  var catEl = h('<div style="flex:1" data-autofocus></div>');
  U.$('.ms-cats', wrap).appendChild(catEl);
  var gridEl = h('<div style="flex:1"></div>');
  U.$('.ms-grid', wrap).appendChild(gridEl);
  var head = U.$('.ms-head', wrap);
  var token = 0;
  var cats = new VList(catEl, { render: simpleRow, rowH: 66, onSelect: function (cat) {
    if (cat.locked) { Parental.ask(function () { App.go(App.current()); }); return; }
    Nav.focus(gridEl);
  }, onFocusItem: function (cat) {
    U.$('.items-title', wrap).textContent = cat.name;
    if (cat.locked) { grid.opts.empty = 'التصنيفات دي مقفولة. اضغط OK واكتب الرمز.'; grid.setItems([]); return; }
    grid.opts.empty = 'جاري التحميل…';
    grid.setItems([]);
    cfg.load(cat).then(function (list) {
      if (cats.current() !== cat) return;
      grid.opts.empty = 'مفيش حاجة في التصنيف ده.';
      var filter = Store.get('mediaFilter');
      if (filter && cat.id !== '__cont') {
        grid.opts.empty = 'مفيش نتائج · راجع الفلترة في الإعدادات';
        list = list.filter(function (it) {
          var year = String(it.year || it.name).match(/(?:19|20)\d{2}/);
          return (!filter.year || (year && +year[0] >= +filter.year)) &&
            (!filter.rating || parseFloat(it.rating) >= +filter.rating) &&
            (!filter.genre || ((it.genre || '') + ' ' + it.name).toLowerCase().indexOf(filter.genre.toLowerCase()) >= 0);
        });
      }
      grid.setItems(list, 0);
    }, function (e) { grid.opts.empty = e.message; grid.setItems([]); });
  } });
  var grid = new VGrid(gridEl, {
    cols: wide ? 4 : 6, rowH: wide ? 250 : 340,
    render: cfg.render || Cards.media,
    onSelect: cfg.onSelect,
    onFocusItem: function (it) {
      var my = ++token;
      Trailer.stopStage();
      var c = Ratings.clean(it.name);
      U.$('.ms-kicker', head).innerHTML = '<span class="h-tag">' + (cfg.type === 'series' ? 'مسلسل' : 'فيلم') + '</span>';
      U.$('.ms-title', head).textContent = c.title || it.name;
      U.$('.ms-meta', head).innerHTML = Ratings.chips({}, it.rating) + (c.year ? '<span class="chip plain">' + U.esc(c.year) + '</span>' : '');
      U.$('.ms-plot', head).textContent = it.plot || '';
      head.classList.remove('in'); void head.offsetWidth; head.classList.add('in');
      setBg(it.backdrop || it.logo || '');
      Catalog.details({ type: cfg.type, id: it.id, name: it.name, plot: it.plot, rating: it.rating, year: it.year, backdrop: it.backdrop, tmdb: it.tmdb }).then(function (d) {
        if (my !== token) return;
        var extra = [d.year, d.genre, d.duration].filter(Boolean).map(function (x) { return '<span class="chip plain">' + U.esc(String(x).split(',').slice(0, 2).join('،')) + '</span>'; }).join('');
        U.$('.ms-meta', head).innerHTML = Ratings.chips(d.ratings, d.rating) + extra;
        U.$('.ms-plot', head).textContent = d.plot || '';
        if (d.backdrop) setBg(d.backdrop);
        var tk = Trailer.keyOf(d.trailer);
        if (tk && cfg.type === 'movie') setTimeout(function () { if (my === token && !Details.isOpen() && !Player.isOpen()) Trailer.stage(tk); }, 2500);
      });
    }
  });
  return {
    cats: cats, grid: grid, wrap: wrap,
    destroy: function () {
      token++;
      Trailer.stopStage();
      document.documentElement.classList.remove('has-stage');
      stage.forEach(function (l) { l.classList.remove('show', 'kb'); l.style.backgroundImage = ''; });
    }
  };
}

/* What came in the last few days: a "الجديد" category on top, and a "جديد" mark on every category
   that got something new. Taken from the newest titles the home screen already knows. */
var NEW_DAYS = 4;
function markNew(list) {
  var now = Date.now() / 1000;
  list.forEach(function (it) { it.isNew = it.added && now - it.added < NEW_DAYS * 86400; });
  return list;
}
function withNew(cats, kind) {
  return within(Catalog.load(false), 6000, { movies: [], series: [] }).then(function (cat) {
    var fresh = markNew((cat[kind] || []).slice()).filter(function (x) { return x.isNew; });
    // "كمّل المشاهدة" first: what was left half way (and, for series, the next episode).
    var cont = History.continueList().filter(function (it) { return kind === 'series' ? (it.type === 'episode' || it.type === 'nextep') : (it.type === 'movie' || !it.type); })
      .map(function (it) { var o = Object.assign({}, it); o._cont = true; if (o.series) o.name = o.series.name + (o.type === 'nextep' ? ' · الحلقة الجاية' : ' · ' + (o.epLabel || '')); return o; });
    var top = cont.length ? [{ id: '__cont', name: 'كمّل المشاهدة', items: cont }] : [];
    if (!fresh.length) return top.concat(cats);
    var ids = {};
    fresh.forEach(function (x) { if (x.cat != null) ids[String(x.cat)] = 1; });
    var out = cats.map(function (c) { var o = Object.assign({}, c); o.isNew = !!ids[String(c.id)]; return o; });
    out.unshift({ id: '__new', name: kind === 'series' ? 'الجديد (حلقات ومسلسلات)' : 'الجديد', isNew: true, items: fresh });
    return top.concat(out);
  });
}

Screens.vod = {
  title: 'أفلام', icon: 'film',
  mount: function (root) {
    var self = this;
    if (!IPTV.hasSub()) return noSubPanel(root, 'لسه مفيش اشتراك');
    if (!IPTV.isXtream()) return noSubPanel(root, 'الأفلام بتشتغل مع اشتراك Xtream بس. لو رابط M3U فيه أفلام هتلاقيها في القنوات.');
    self.ui = mediaBrowser(root, {
      type: 'movie', catTitle: 'تصنيفات الأفلام',
      load: function (cat) {
        if (cat.id === '__new' || cat.id === '__cont') return Promise.resolve(cat.items);
        return IPTV.loadVod(cat.id).then(function (l) { return markNew(l.map(function (x) { x.type = 'movie'; return x; })); });
      },
      hint: 'OK للتفاصيل والإعلان',
      onSelect: function (it) { Trailer.stopStage(); if (it._cont) { History.resume(it, function () { Nav.focus(self.ui.grid.el); }); return; } Details.open(it, self.ui.grid.el); }
    });
    U.loading(true);
    IPTV.loadVodCats().then(function (c) {
      return withNew(Parental.filter(c), 'movies').then(function (cats) { self.ui.cats.setItems(cats, 0); Nav.focus(self.ui.cats.el); });
    }, function (e) { U.toast(e.message); }).then(function () { U.loading(false); });
  },
  unmount: function () { if (this.ui) this.ui.destroy(); this.ui = null; },
  back: function () {
    if (this.ui && Nav.current() === this.ui.grid.el) { Nav.focus(this.ui.cats.el); return true; }
    return false;
  }
};

Screens.series = {
  title: 'مسلسلات', icon: 'series',
  mount: function (root, params) {
    var self = this;
    self.root = root;
    self.mode = 'list';
    if (!IPTV.hasSub()) return noSubPanel(root, 'لسه مفيش اشتراك');
    if (!IPTV.isXtream()) return noSubPanel(root, 'المسلسلات بتشتغل مع اشتراك Xtream بس.');
    if (params && params.open) { self.fromHome = true; return self.showEpisodes(params.open); }
    self.showList();
  },
  unmount: function () { if (this.ui && this.ui.destroy) this.ui.destroy(); this.ui = null; },
  showList: function (restore) {
    var self = this;
    if (self.ui && self.ui.destroy) self.ui.destroy();
    self.mode = 'list';
    self.ui = mediaBrowser(self.root, {
      type: 'series', catTitle: 'تصنيفات المسلسلات', hint: 'OK للمواسم والحلقات',
      load: function (cat) {
        if (cat.id === '__new' || cat.id === '__cont') return Promise.resolve(cat.items);
        return IPTV.loadSeries(cat.id).then(function (l) { return markNew(l.map(function (x) { x.type = 'series'; return x; })); });
      },
      onSelect: function (it) {
        if (it._cont) { History.resume(it, function () { Nav.focus(self.ui.grid.el); }); return; }
        self.lastPos = { catIndex: self.ui.cats.index, item: self.ui.grid.index };
        self.showEpisodes(it);
      }
    });
    U.loading(true);
    IPTV.loadSeriesCats().then(function (c) { return withNew(Parental.filter(c), 'series'); }).then(function (c) {
      self.ui.cats.setItems(c, restore ? restore.catIndex : 0);
      Nav.focus(self.ui.cats.el);
      if (restore) {
        var tries = 0;
        var wait = setInterval(function () {
          if (self.ui.grid.items.length || ++tries > 30) {
            clearInterval(wait);
            self.ui.grid.setItems(self.ui.grid.items, restore.item);
            Nav.focus(self.ui.grid.el);
          }
        }, 150);
      }
    }, function (e) { U.toast(e.message); }).then(function () { U.loading(false); });
  },
  showEpisodes: function (series) {
    var self = this;
    if (self.ui && self.ui.destroy) self.ui.destroy();
    self.mode = 'episodes';
    self.root.innerHTML = '';
    var wrap = h('<div class="media-screen episodes">' +
      '<div class="ms-head in"><div class="ms-kicker"><span class="h-tag">مسلسل</span></div><div class="ms-title">' + U.esc(Ratings.clean(series.name).title || series.name) + '</div><div class="ms-meta"></div><div class="ms-plot">' + U.esc(series.plot || '') + '</div></div>' +
      '<div class="ms-body"><div class="col ms-cats"><div class="col-title"><span>المواسم</span></div></div><div class="col ms-grid"><div class="col-title"><span class="items-title">الحلقات</span><span class="small">OK تشغيل · رجوع للمسلسلات</span></div></div></div></div>');
    self.root.appendChild(wrap);
    var stage = U.$$('#stage .st-layer');
    document.documentElement.classList.add('has-stage');
    stage[0].style.backgroundImage = series.backdrop || series.logo ? 'url("' + String(series.backdrop || series.logo).replace(/"/g, '%22') + '")' : '';
    stage[0].classList.add('show', 'kb'); stage[1].classList.remove('show');
    var catEl = h('<div style="flex:1" data-autofocus></div>'); U.$('.ms-cats', wrap).appendChild(catEl);
    var epEl = h('<div style="flex:1"></div>'); U.$('.ms-grid', wrap).appendChild(epEl);
    var eps = new VList(epEl, { rowH: 84, empty: 'مفيش حلقات',
      render: function (ep) { return '<span class="num">' + U.esc(ep.num || '') + '</span>' + (ep.img ? U.img(ep.img, 'lg wide') : '') + '<span class="nm">' + U.esc(ep.name) + '</span>'; },
      onFocusItem: function (ep) { if (ep.plot) U.$('.ms-plot', wrap).textContent = ep.plot; },
      onSelect: function (ep, i) {
        var s = seasons.current();
        Player.play(History.episodeItem(series, s, i), { kind: 'vod', onClose: function () { Nav.focus(epEl); } });
      }
    });
    var seasons = new VList(catEl, { rowH: 66, render: simpleRow, onSelect: function () { Nav.focus(epEl); },
      onFocusItem: function (s) { U.$('.items-title', wrap).textContent = s.name; eps.setItems(s.episodes, 0); } });
    self.ui = { cats: seasons, grid: eps, destroy: function () {
      document.documentElement.classList.remove('has-stage');
      stage.forEach(function (l) { l.classList.remove('show', 'kb'); l.style.backgroundImage = ''; });
    } };
    U.loading(true);
    IPTV.seriesInfo(series.id).then(function (d) {
      seasons.setItems(d.seasons, 0);
      Nav.focus(d.seasons.length === 1 ? epEl : catEl);
      var info = d.info || {};
      var bd = Array.isArray(info.backdrop_path) ? info.backdrop_path[0] : info.backdrop_path;
      if (bd) stage[0].style.backgroundImage = 'url("' + String(bd).replace(/"/g, '%22') + '")';
      Ratings.get({ name: series.name, tmdb: info.tmdb || info.tmdb_id, year: (info.releaseDate || info.release_date || '').slice(0, 4) }, 'series').then(function (r) {
        U.$('.ms-meta', wrap).innerHTML = Ratings.chips(r, info.rating || series.rating) + (info.genre ? '<span class="chip plain">' + U.esc(String(info.genre).split(',').slice(0, 2).join('،')) + '</span>' : '');
        if (!U.$('.ms-plot', wrap).textContent) U.$('.ms-plot', wrap).textContent = info.plot || r.overview || '';
        if (r.backdrop) stage[0].style.backgroundImage = 'url("' + r.backdrop + '")';
      });
    }, function (e) { U.toast(e.message); }).then(function () { U.loading(false); });
  },
  back: function () {
    if (!this.ui) return false;
    if (Nav.current() === this.ui.grid.el) { Nav.focus(this.ui.cats.el); return true; }
    if (this.mode === 'episodes') {
      if (this.fromHome) { this.fromHome = false; App.go('home'); return true; }
      this.showList(this.lastPos); return true;
    }
    return false;
  }
};
