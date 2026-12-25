/*
 * Radio from the free radio-browser.info directory: Quran radio, Egyptian and Arabic stations.
 * Only stations that passed the directory's last check are listed. Keeps playing on other screens
 * and with the screen turned off.
 */
var Radio = (function () {
  var HOSTS = ['de1', 'de2', 'fi1', 'nl1'];
  var cache = {};
  var audio = null, cur = null, retry = 0, live = false, cands = [], dog = null;
  var CATS = [
    { id: 'quran', name: 'القرآن الكريم', q: [['name', 'القرآن الكريم'], ['tag', 'quran'], ['name', 'quran']] },
    { id: 'eg', name: 'إذاعات مصر', q: [['countrycode', 'EG']] },
    { id: 'ar', name: 'إذاعات عربية', q: [['language', 'arabic']] },
    { id: 'news', name: 'أخبار', q: [['tag', 'news', 'arabic']] },
    { id: 'fav', name: 'المفضلة', fav: true }
  ];

  function fetchHosts(path, i) {
    i = i || 0;
    if (i >= HOSTS.length) return Promise.reject(new Error('دليل الإذاعات مش متاح دلوقتي'));
    return Net.json('https://' + HOSTS[i] + '.api.radio-browser.info' + path, 12000).catch(function () { return fetchHosts(path, i + 1); });
  }

  function clean(list) {
    var seen = {};
    return (list || []).filter(function (s) {
      if (!s.url_resolved || String(s.lastcheckok) !== '1') return false;
      if (s.codec && !/mp3|aac/i.test(s.codec)) return false;
      var k = Fuzzy.norm(s.name);
      if (seen[k]) return false;
      seen[k] = 1;
      return true;
    }).map(function (s) {
      return { id: s.stationuuid, name: String(s.name || '').trim(), url: s.url_resolved, alt: s.url && s.url !== s.url_resolved ? s.url : '', logo: s.favicon || '', country: s.country || '', codec: s.codec || '', bitrate: s.bitrate || 0, tags: s.tags || '' };
    });
  }

  function list(cat) {
    if (cat.fav) return Promise.resolve(Store.get('radioFavs') || []);
    if (cache[cat.id] && Date.now() - cache[cat.id].at < 3 * 3600000) return Promise.resolve(cache[cat.id].v);
    var reqs = cat.q.map(function (q) {
      var p = '/json/stations/search?hidebroken=true&order=clickcount&reverse=true&limit=60&' + q[0] + '=' + encodeURIComponent(q[1]) + (q[2] ? '&language=' + q[2] : '');
      return fetchHosts(p).catch(function () { return []; });
    });
    return Promise.all(reqs).then(function (r) {
      var v = clean([].concat.apply([], r));
      if (!v.length) throw new Error('مفيش إذاعات دلوقتي');
      cache[cat.id] = { at: Date.now(), v: v };
      return v;
    });
  }

  function el() {
    if (!audio) bindAudio(document.getElementById('radio-audio'));
    return audio;
  }
  function bindAudio(a) {
    audio = a;
    {
      audio.addEventListener('playing', function () { live = true; clearTimeout(dog); try { audio.muted = false; audio.volume = 1; } catch (e) { /* ignore */ } ui(); });
      audio.addEventListener('pause', function () { live = false; ui(); });
      audio.addEventListener('waiting', function () { live = false; ui(); });
      audio.addEventListener('error', function () { if (cur && audio.getAttribute('src')) next('error ' + (audio.error ? audio.error.code : '')); });
    }
  }

  /* The ways to reach one station: its resolved address, its listed address, and the plain-http
     form of each (some TVs refuse a station's certificate). */
  function candidates(st) {
    var out = [];
    [st.url, st.alt].forEach(function (u) {
      if (!u) return;
      if (out.indexOf(u) < 0) out.push(u);
      if (/^https:/i.test(u)) { var h = u.replace(/^https:/i, 'http:'); if (out.indexOf(h) < 0) out.push(h); }
    });
    return out;
  }

  function tryNext() {
    var a = el();
    var u = cands.shift();
    if (!u) { U.toast('الإذاعة دي مش شغالة دلوقتي، جرّب غيرها'); stop(); return; }
    live = false;
    var r = AudioRoute.prepare(a, u, { bind: bindAudio });
    a = r.el;
    a.src = r.url;
    a.volume = 1;
    a.muted = false;
    a.play().catch(function (e) { if (e && e.name === 'NotSupportedError') next('not supported'); });
    clearTimeout(dog);
    dog = setTimeout(function () { if (cur && !live) next('timeout'); }, 12000);
    ui();
  }

  function next(why) {
    console.log('[radio] ' + why);
    clearTimeout(dog);
    try { el().pause(); el().removeAttribute('src'); el().load(); } catch (e) { /* ignore */ }
    setTimeout(tryNext, 300);
  }

  function play(st) {
    if (typeof Devotional !== 'undefined' && Devotional.current()) Devotional.stop();
    if (typeof Trailer !== 'undefined') Trailer.silence();
    cur = st;
    retry = 0;
    cands = candidates(st);
    tryNext();
    // Tell the directory which station was played (it keeps its list of popular stations this way).
    fetchHosts('/json/url/' + encodeURIComponent(st.id)).catch(function () {});
    ui();
  }

  function stop() {
    if (!audio) return;
    cur = null; live = false; cands = []; clearTimeout(dog);
    try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch (e) { /* ignore */ }
    ui();
  }

  function toggle() { if (!cur) return; if (el().paused) el().play().catch(function () {}); else el().pause(); }
  function playing() { return !!cur && audio && !audio.paused && live; }
  function loading() { return !!cur && audio && !audio.paused && !live; }
  function current() { return cur; }

  function isFav(st) { return (Store.get('radioFavs') || []).some(function (x) { return x.id === st.id; }); }
  function toggleFav(st) {
    var f = Store.get('radioFavs') || [], i = -1;
    f.forEach(function (x, k) { if (x.id === st.id) i = k; });
    if (i >= 0) f.splice(i, 1); else f.push(st);
    Store.set('radioFavs', f);
    return i < 0;
  }

  var listeners = [];
  function onChange(fn) { listeners.push(fn); }
  function ui() {
    var mini = document.getElementById('radio-mini');
    if (mini) {
      mini.classList.toggle('hidden', !cur || (typeof App !== 'undefined' && App.current() === 'radio'));
      if (cur) mini.innerHTML = '<span class="eq' + (playing() ? ' on' : '') + '"><i></i><i></i><i></i><i></i></span>' + U.logo(cur.logo, cur.name, 'rm-lg', ICONS.icon('radio')) + '<span class="rm-nm">' + U.esc(cur.name) + '</span><span class="rm-k">⏯</span>';
    }
    listeners.forEach(function (f) { try { f(); } catch (e) { /* ignore */ } });
  }

  /* Screen off: a black screen with a slowly moving clock, the radio keeps playing. Any key wakes it. */
  var offTimer = null;
  function screenOff() {
    var o = document.getElementById('screen-off');
    o.classList.remove('hidden');
    var move = function () {
      o.innerHTML = '<div class="so-box" style="top:' + (10 + Math.random() * 70) + '%;left:' + (5 + Math.random() * 65) + '%"><div class="so-t">' + U.esc(U.time(new Date())) + '</div>' +
        (cur ? '<div class="so-s"><span class="eq on"><i></i><i></i><i></i><i></i></span> ' + U.esc(cur.name) + '</div>' : '') + '<div class="so-h">أي زرار يرجّع الشاشة</div></div>';
    };
    move();
    clearInterval(offTimer);
    offTimer = setInterval(move, 20000);
  }
  function screenOn() { clearInterval(offTimer); document.getElementById('screen-off').classList.add('hidden'); }
  function isOff() { var o = document.getElementById('screen-off'); return o && !o.classList.contains('hidden'); }

  return { CATS: CATS, list: list, play: play, stop: stop, toggle: toggle, playing: playing, loading: loading, current: current, isFav: isFav, toggleFav: toggleFav,
    onChange: onChange, screenOff: screenOff, screenOn: screenOn, isOff: isOff };
})();

Screens.radio = {
  title: 'الراديو', icon: 'radio',
  mount: function (root) {
    var self = this;
    var ui = threeCols(root, {
      catTitle: 'الإذاعات', itemTitle: 'المحطات', catWidth: 360, itemRowH: 84,
      hint: 'OK تشغيل · <span class="key y">أصفر</span> مفضلة',
      catRender: function (c) { return '<span class="nm">' + U.esc(c.name) + '</span>'; },
      itemRender: function (s) {
        var on = Radio.current() && Radio.current().id === s.id;
        return U.logo(s.logo, s.name, 'rd-lg', ICONS.icon('radio')) + '<span class="nm">' + U.esc(s.name) + '<small>' + U.esc([s.country, s.bitrate ? s.bitrate + 'kbps' : ''].filter(Boolean).join(' · ')) + '</small></span>' +
          (Radio.isFav(s) ? '<span class="fav">★</span>' : '') + (on ? '<span class="eq' + (Radio.playing() ? ' on' : '') + '"><i></i><i></i><i></i><i></i></span>' : '');
      },
      onCat: function (cat) {
        ui.itemsTitle.textContent = cat.name;
        ui.items.opts.empty = 'جاري تحميل المحطات…';
        ui.items.setItems([]);
        Radio.list(cat).then(function (l) {
          if (ui.cats.current() !== cat) return;
          ui.items.opts.empty = cat.fav ? 'لسه مضفتش إذاعات للمفضلة. اضغط الأصفر على أي محطة.' : 'مفيش محطات.';
          ui.items.setItems(l, 0);
        }, function (e) { ui.items.opts.empty = 'تعذّر التحميل: ' + e.message; ui.items.setItems([]); });
      },
      onSelect: function (s) { Radio.play(s); self.renderNow(); ui.items.draw(); },
      onItem: function () {}
    });
    self.ui = ui;
    self.renderNow();
    Radio.onChange(function () { if (self.ui && self.ui.wrap.isConnected) { self.renderNow(); self.ui.items.draw(); } });
    ui.cats.setItems(Radio.CATS, 0);
  },
  renderNow: function () {
    var info = this.ui.info, s = Radio.current();
    var old = U.$$('.rd-acts .row', info), fi = old.indexOf(Nav.current());
    if (!s) { info.innerHTML = '<div class="rd-now empty">' + ICONS.icon('radio') + '<div class="iname">اختار إذاعة</div><div class="imeta">الراديو بيفضل شغال وإنت بتتنقل في التطبيق، وتقدر تطفي الشاشة وتسمع.</div></div>'; return; }
    info.innerHTML = '<div class="rd-now"><div class="rd-art">' + U.logo(s.logo, s.name, 'rd-big', ICONS.icon('radio')) + '<span class="eq big' + (Radio.playing() ? ' on' : '') + '"><i></i><i></i><i></i><i></i><i></i></span></div>' +
      '<div class="iname">' + U.esc(s.name) + '</div><div class="imeta">' + U.esc([s.country, s.codec, s.bitrate ? s.bitrate + 'kbps' : ''].filter(Boolean).join(' · ')) + '</div>' +
      (Radio.loading() ? '<div class="imeta rd-wait">بيتصل بالإذاعة…</div>' : '') +
      '<div class="rd-acts"></div></div>';
    var acts = U.$('.rd-acts', info);
    [[Radio.playing() || Radio.loading() ? 'إيقاف مؤقت' : 'تشغيل', function () { Radio.toggle(); }], ['إطفاء الشاشة', function () { Radio.screenOff(); }], ['إيقاف الراديو', function () { Radio.stop(); }]].forEach(function (a, i) {
      var b = h('<div class="row' + (i === 0 ? ' btn' : '') + '">' + a[0] + '</div>');
      Nav.make(b, a[1]);
      acts.appendChild(b);
    });
    if (fi >= 0) Nav.focus(acts.children[Math.min(fi, acts.children.length - 1)]);
    else if (old.length && !(Nav.current() && Nav.current().isConnected)) Nav.focus(acts.children[0]);
  },
  key: function (e) {
    if (e.keyCode === KEY.YELLOW && this.ui && Nav.current() === this.ui.items.el && this.ui.items.current()) {
      var on = Radio.toggleFav(this.ui.items.current());
      U.toast(on ? 'اتضافت للمفضلة' : 'اتشالت من المفضلة');
      this.ui.items.draw();
      return true;
    }
    return false;
  }
};
