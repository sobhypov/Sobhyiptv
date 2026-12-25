/* Smart search across live channels, movies, series and free channels: any part of a word, Arabic letter forms, small typos. */
Screens.search = {
  title: 'بحث', icon: 'search',
  mount: function (root, params) {
    var self = this;
    root.innerHTML = '';
    var outer = h('<div class="home2 search-screen"><div class="home-inner"></div></div>');
    root.appendChild(outer);
    var inner = U.$('.home-inner', outer);
    Nav.scroller(outer, inner);
    var head = h('<div class="sr-head"><div class="sr-box focusable" data-autofocus><span class="sr-ic">' + ICONS.icon('search') + '</span><input placeholder="اكتب اسم قناة أو فيلم أو مسلسل… حتى جزء من الكلمة"><span class="sr-count"></span></div>' +
      '<div class="sr-hint">' + U.esc(params.hint || 'البحث بيلاقي أي جزء من الاسم، ومش بيفرق بين أ وا وإ أو ة وه، وبيستحمل غلطة صغيرة في الكتابة. تقدر تكتب من موبايلك كمان.') + '</div></div>');
    inner.appendChild(head);
    var box = U.$('.sr-box', head), input = U.$('input', head);
    input.tabIndex = -1;
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('spellcheck', 'false');
    input._onDone = function () { Nav.focus(box); };
    Nav.make(box, function () { input.focus(); });
    self.box = box; self.input = input; self.count = U.$('.sr-count', head);
    self.results = h('<div class="sr-results"></div>');
    inner.appendChild(self.results);
    self.rails = new Rails(self.results, { inline: true });
    var run = U.debounce(function () { self.run(input.value); }, 380);
    input.addEventListener('input', run);
    input.addEventListener('keydown', function (e) {
      if (e.keyCode === 13 || e.keyCode === 65376) {
        e.preventDefault();
        input.blur();
        self.run(input.value);
      }
    });
    if (params.q) { input.value = params.q; self.run(params.q); } else self.showRecent();
  },

  setQuery: function (q) { this.input.value = q; this.run(q); },

  showRecent: function () {
    var self = this;
    self.results.innerHTML = '';
    self.rails = new Rails(self.results, { inline: true });
    var rec = Store.get('searches') || [];
    if (rec.length) {
      self.rails.add({ kind: 'shortcut', title: 'بحثت قبل كده عن', items: rec.map(function (q) { return { ic: 'search', name: q, sub: '' }; }),
        render: Cards.shortcut, onSelect: function (s) { self.setQuery(s.name); } });
    }
    self.count.textContent = '';
  },

  remember: U.debounce(function (q) {
    q = String(q || '').trim();
    if (q.length < 2) return;
    var rec = (Store.get('searches') || []).filter(function (x) { return x !== q; });
    rec.unshift(q);
    Store.set('searches', rec.slice(0, 8));
  }, 2500),

  run: function (q) {
    var self = this;
    q = String(q || '').trim();
    var seq = self.seq = (self.seq || 0) + 1;
    if (q.length < 2) { self.showRecent(); return; }
    self.count.textContent = 'بدوّر…';
    var hide = function (list) {
      return Parental.active() ? list.filter(function (x) { return !Parental.isAdult(x.name) && !Parental.isAdult(x.group || ''); }) : list;
    };
    var live = IPTV.hasSub()
      ? IPTV.loadLive().then(function (l) { return Fuzzy.search(hide(l.channels), q, function (c) { return c.name; }, 40); }).catch(function () { return []; })
      : Promise.resolve([]);
    var free = [];
    Object.keys(IPTV.free || {}).forEach(function (k) { free = free.concat(IPTV.free[k]); });
    var cat = IPTV.isXtream() ? Catalog.search(q).catch(function () { return { movies: [], series: [] }; }) : Promise.resolve({ movies: [], series: [] });
    Promise.all([live, cat]).then(function (r) {
      if (seq !== self.seq) return;
      var ch = r[0], mv = hide(r[1].movies), sr = hide(r[1].series);
      var fr = Fuzzy.search(free, q, function (c) { return c.name; }, 30);
      self.results.innerHTML = '';
      self.rails = new Rails(self.results, { inline: true });
      var mark = function (row) {
        if (!row) return;
        U.$$('.card', row).forEach(function (c) {
          var t = U.$('.ctitle', c);
          if (t && c._item) t.innerHTML = Fuzzy.highlight(Ratings.clean(c._item.name).title || c._item.name, q, U.esc);
        });
      };
      mark(self.rails.add({ kind: 'channel', title: 'القنوات', note: ch.length + ' نتيجة', items: ch, render: Cards.channel,
        onSelect: function (c, i, el) { Player.play(c, { list: ch, index: i, kind: 'live', onClose: function () { Nav.focus(el); } }); } }));
      mark(self.rails.add({ kind: 'media', title: 'الأفلام', note: mv.length + ' نتيجة', items: mv, render: Cards.media,
        onSelect: function (it, i, el) { Details.open(it, el); } }));
      mark(self.rails.add({ kind: 'media', title: 'المسلسلات', note: sr.length + ' نتيجة', items: sr, render: Cards.media,
        onSelect: function (it, i, el) { Details.open(it, el); } }));
      mark(self.rails.add({ kind: 'channel', title: 'قنوات مجانية', note: fr.length + ' نتيجة', items: fr, render: Cards.channel,
        onSelect: function (c, i, el) { Player.play(c, { list: fr, index: i, kind: 'live', onClose: function () { Nav.focus(el); } }); } }));
      var total = ch.length + mv.length + sr.length + fr.length;
      self.count.textContent = total ? total + ' نتيجة' : '';
      if (!total) self.results.appendChild(h('<div class="panel muted sr-empty">مفيش نتايج لـ «' + U.esc(q) + '». جرّب كلمة أقصر أو جزء تاني من الاسم.</div>'));
      else self.remember(q);
    });
  },

  back: function () {
    if (document.activeElement === this.input) { this.input.blur(); Nav.focus(this.box); return true; }
    return false;
  }
};
