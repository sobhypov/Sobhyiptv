/*
 * Kids profile: a simple, colourful screen with only kids' channels, cartoons and kids' series.
 * The menu, settings and other sections are hidden; leaving needs the parental PIN.
 */
var Kids = (function () {
  var RE = /kid|child|cartoon|anim|disney|nick|junior|baby|toon|spacetoon|cbeebies|boomerang|majid|أطفال|اطفال|كرتون|كارتون|سبيس|كيدز|براعم|ماجد|طيور|أنمي|انمي|الجزيرة للأطفال|ج ?ج/i;

  function active() { return Store.get('profile') === 'kids'; }
  function isKids(name) { return RE.test(String(name || '')) && !Parental.isAdult(name); }

  function enter() {
    Store.set('profile', 'kids');
    document.documentElement.classList.add('kids-mode');
    App.go('kids');
  }

  function exit() {
    Parental.askPin('اكتب الرمز عشان تخرج من وضع الأطفال', function () {
      Store.set('profile', 'main');
      document.documentElement.classList.remove('kids-mode');
      App.rebuild('home');
    });
  }

  function apply() { document.documentElement.classList.toggle('kids-mode', active()); }

  function channels() {
    if (!IPTV.hasSub()) return Promise.resolve([]);
    return IPTV.loadLive().then(function (live) {
      return live.channels.filter(function (c) { return isKids(c.group) || isKids(c.name); }).slice(0, 80);
    }).catch(function () { return []; });
  }

  function vod() {
    if (!IPTV.isXtream()) return Promise.resolve([]);
    return IPTV.loadVodCats().then(function (cats) {
      var ks = cats.filter(function (c) { return isKids(c.name); }).slice(0, 4);
      return Promise.all(ks.map(function (c) { return IPTV.loadVod(c.id).catch(function () { return []; }); }));
    }).then(function (r) {
      return [].concat.apply([], r).filter(function (x) { return !Parental.isAdult(x.name); }).slice(0, 60).map(function (x) { x.type = 'movie'; return x; });
    }).catch(function () { return []; });
  }

  function series() {
    if (!IPTV.isXtream()) return Promise.resolve([]);
    return IPTV.loadSeriesCats().then(function (cats) {
      var ks = cats.filter(function (c) { return isKids(c.name); }).slice(0, 3);
      return Promise.all(ks.map(function (c) { return IPTV.loadSeries(c.id).catch(function () { return []; }); }));
    }).then(function (r) {
      return [].concat.apply([], r).slice(0, 40).map(function (x) { x.type = 'series'; return x; });
    }).catch(function () { return []; });
  }

  /* Free kids channels from the public iptv-org list. */
  function free() {
    return IPTV.loadFree('kids').then(function (l) { return l.filter(function (c) { return !Parental.isAdult(c.name); }).slice(0, 40); }).catch(function () { return []; });
  }

  return { active: active, enter: enter, exit: exit, apply: apply, isKids: isKids, channels: channels, vod: vod, series: series, free: free };
})();

Screens.kids = {
  title: 'وضع الأطفال', nav: 'الأطفال', icon: 'star',
  mount: function (root) {
    var self = this;
    root.innerHTML = '';
    var outer = h('<div class="home2 kids-screen"><div class="home-inner"></div></div>');
    root.appendChild(outer);
    var inner = U.$('.home-inner', outer);
    Nav.scroller(outer, inner);
    var head = h('<div class="kd-head"><div class="kd-hi"><span class="kd-sun"></span><div><div class="kd-t">أهلاً يا بطل!</div><div class="kd-s">اختار اللي تحب تتفرج عليه</div></div></div></div>');
    var exitBtn = h('<div class="hbtn kd-exit">' + ICONS.icon('lock') + ' خروج</div>');
    Nav.make(exitBtn, function () { Kids.exit(); });
    head.appendChild(exitBtn);
    inner.appendChild(head);
    self.rails = new Rails(inner, { inline: true });
    var loading = h('<div class="kd-loading">بجهّز الكرتون…</div>');
    inner.appendChild(loading);
    Promise.all([Kids.channels(), Kids.vod(), Kids.series(), Kids.free()]).then(function (r) {
      if (!outer.isConnected) return;
      loading.remove();
      var any = false;
      var add = function (def) { if (self.rails.add(def)) any = true; };
      add({ kind: 'channel', title: 'قنوات الكرتون', items: r[0], render: Cards.channel,
        onSelect: function (c, i, el) { Player.play(c, { list: r[0], index: i, kind: 'live', onClose: function () { Nav.focus(el); } }); } });
      add({ kind: 'media', title: 'أفلام كرتون', items: r[1], render: Cards.media,
        onSelect: function (it, i, el) { Player.play({ name: it.name, logo: it.logo, key: 'vod:' + it.id, playUrl: IPTV.vodUrl(it), type: 'movie' }, { kind: 'vod', onClose: function () { Nav.focus(el); } }); } });
      add({ kind: 'media', title: 'مسلسلات كرتون', items: r[2], render: Cards.media,
        onSelect: function (it) { Screens.kids.openSeries(it); } });
      add({ kind: 'channel', title: 'قنوات أطفال مجانية', items: r[3], render: Cards.channel,
        onSelect: function (c, i, el) { Player.play(c, { list: r[3], index: i, kind: 'live', onClose: function () { Nav.focus(el); } }); } });
      if (!any) inner.appendChild(h('<div class="panel muted" style="margin:20px 6px">مش لاقي قنوات أو أفلام أطفال في الاشتراك دلوقتي.</div>'));
      var first = U.$('.kids-screen .rail .card');
      if (first) Nav.focus(first);
    });
  },
  openSeries: function (it) {
    IPTV.seriesInfo(it.id).then(function (d) {
      var eps = [];
      d.seasons.forEach(function (s) { s.episodes.forEach(function (e) { eps.push({ s: s, e: e }); }); });
      if (!eps.length) return U.toast('مفيش حلقات');
      var list = eps.map(function (x) { return { name: it.name + ' · ' + x.e.name, logo: x.e.img || it.logo, key: 'ep:' + x.e.id, playUrl: IPTV.episodeUrl(x.e), type: 'episode' }; });
      Player.play(list[0], { kind: 'vod', list: list, index: 0 });
    }, function () { U.toast('تعذّر تحميل الحلقات'); });
  },
  back: function () { return true; }
};
