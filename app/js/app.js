/* App shell: sidebar, routing, remote keys, clock, news ticker, dialogs. */
var App = (function () {
  var order = ['home', 'live', 'vod', 'series', 'library', 'matches', 'tables', 'favorites', 'search', 'radio', 'devotional', 'news', 'inbox', 'free', 'settings'];
  var cur = null, curName = null;
  var api = {};
  var backArmed = 0;
  var modalReturn = null;

  function buildSidebar() {
    var nav = U.$('#sidebar');
    nav.innerHTML = '';
    order.forEach(function (name) {
      var s = Screens[name];
      var it = h('<div class="nav-item" data-screen="' + name + '"><span class="ic">' + ICONS.icon(s.icon) + '</span><span>' + U.esc(s.nav || s.title) + '</span></div>');
      Nav.make(it, function () { api.go(name); });
      nav.appendChild(it);
    });
    if(typeof Cloud!=='undefined' && typeof updateInboxBadge==='function')updateInboxBadge();
  }

  api.go = function (name, params) {
    if (typeof Details !== 'undefined' && Details.isOpen()) Details.close(true);
    if (Kids.active() && name !== 'kids') { name = 'kids'; params = {}; }
    if (cur && cur.unmount) { try { cur.unmount(); } catch (e) { console.log(e); } }
    curName = name;
    cur = Screens[name];
    var navName = name === 'account' ? 'settings' : name;
    U.$$('.nav-item').forEach(function (n) { n.classList.toggle('active', n.getAttribute('data-screen') === navName); });
    U.$('#screen-title').textContent = name === 'home' ? '' : cur.title;
    U.$('#ticker').classList.toggle('hidden', name === 'news');
    var rm = U.$('#radio-mini'); if (rm && Radio.current()) rm.classList.toggle('hidden', name === 'radio');
    var root = U.$('#screen');
    root.innerHTML = '';
    cur.mount(root, params || {});
    setTimeout(function () {
      var pref = U.$('#screen [data-autofocus].focusable') || U.$('#screen .focusable');
      Nav.focus(pref || U.$('.nav-item.active'));
    }, 0);
  };

  api.field = function (label, value, type, placeholder) {
    var el = h('<div class="field focusable"><label>' + U.esc(label) + '</label><input></div>');
    var input = U.$('input', el);
    input.type = type === 'password' ? 'password' : (type === 'url' ? 'url' : 'text');
    input.value = value || '';
    if (placeholder) input.placeholder = placeholder;
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('autocapitalize', 'off');
    input.setAttribute('spellcheck', 'false');
    input.tabIndex = -1;
    input._onDone = function () { Nav.focus(el); };
    input.addEventListener('blur', function () { if (Nav.current() !== el) Nav.focus(el); });
    return { el: el, input: input };
  };

  var cleanup;
  api.releaseMediaModal = function () { if (cleanup) api.closeModal(); };
  api.modal = function (o) {
    api.releaseMediaModal();
    cleanup = o.cleanup;
    var box = U.$('#modal-box');
    box.style.width = o.wide ? '92vw' : '';
    box.className = 'modal-box';
    box.innerHTML = '<h2>' + U.esc(o.title || '') + '</h2>';
    if (o.html) box.appendChild(h('<div>' + o.html + '</div>'));
    (o.body || []).forEach(function (b) { box.appendChild(b); });
    var acts = h('<div class="modal-actions"></div>');
    var first = null;
    (o.actions || []).forEach(function (a) {
      var b = h('<div class="row ' + (a.primary ? 'btn' : '') + '">' + U.esc(a.label) + '</div>');
      Nav.make(b, a.fn);
      if (!first) first = b;
      acts.appendChild(b);
    });
    box.appendChild(acts);
    modalReturn = Nav.current();
    U.$('#modal').classList.remove('hidden');
    Nav.focus(o.focus || first);
  };

  api.closeModal = function () {
    if (cleanup) { cleanup(); cleanup = null; }
    U.$('#modal').classList.add('hidden');
    var r = modalReturn;
    modalReturn = null;
    if (r && r.isConnected) Nav.focus(r); else Nav.ensure();
  };

  api.alert = function (title, html) {
    api.modal({ title: title, html: '<p>' + html + '</p>', actions: [{ label: 'تمام', primary: true, fn: api.closeModal }] });
  };

  api.confirm = function (text, yes) {
    api.modal({ title: text, actions: [
      { label: 'أيوه', primary: true, fn: function () { api.closeModal(); yes(); } },
      { label: 'لأ', fn: api.closeModal }
    ] });
  };

  function onBack() {
    if (!U.$('#modal').classList.contains('hidden')) { api.closeModal(); return; }
    if (cur && cur.back && cur.back()) return;
    if (Kids.active()) return;
    var c = Nav.current();
    if (c && c.classList.contains('nav-item') && curName !== 'home') { api.go('home'); return; }
    if (curName !== 'home') {
      // First Back goes to the menu, the next one to Home.
      var active = U.$('.nav-item.active');
      if (c !== active) { Nav.focus(active); return; }
      api.go('home');
      return;
    }
    if (Date.now() - backArmed < 2500) { exitApp(); return; }
    backArmed = Date.now();
    U.toast('اضغط رجوع تاني عشان تخرج');
  }

  function exitApp() {
    if (window.__SOBHY_STORE) {
      try { tizen.application.getCurrentApplication().exit(); return; } catch (e) { /* browser test */ }
    }
    try { history.back(); } catch (e) { /* ignore */ }
    setTimeout(function () {
      try { tizen.application.getCurrentApplication().exit(); } catch (e) { /* ignore */ }
    }, 400);
  }

  function onKey(e) {
    var k = e.keyCode;
    if (Radio.isOff()) { Radio.screenOn(); e.preventDefault(); return; }
    if (Follow.alertOpen()) { if (Follow.handleAlert(e)) e.preventDefault(); return; }
    if (Player.isOpen()) { if (Player.handle(e)) e.preventDefault(); return; }
    var inInput = document.activeElement && document.activeElement.tagName === 'INPUT';
    if(!inInput && typeof Devotional!=='undefined' && Devotional.current() && U.$('#modal').classList.contains('hidden')){
      if(k===KEY.PLAYPAUSE){Devotional.toggle();e.preventDefault();return;}
      if(k===KEY.PLAY){if(!Devotional.playing())Devotional.toggle();e.preventDefault();return;}
      if(k===KEY.PAUSE){if(Devotional.playing())Devotional.toggle();e.preventDefault();return;}
      if(k===KEY.STOP){Devotional.stop();e.preventDefault();return;}
      if(k===KEY.FF||k===KEY.RW){Devotional.seek(k===KEY.FF?15:-15);e.preventDefault();return;}
    }
    if (Details.isOpen() && !inInput && U.$('#modal').classList.contains('hidden')) {
      if (k === KEY.BACK || k === KEY.ESC || k === KEY.BACKSPACE) { e.preventDefault(); Details.back(); return; }
      if (Nav.handle(e)) e.preventDefault();
      return;
    }
    if (!inInput && Radio.current() && (k === KEY.PLAYPAUSE || k === KEY.PLAY || k === KEY.PAUSE)) { Radio.toggle(); e.preventDefault(); return; }
    if (!inInput && Radio.current() && k === KEY.STOP) { Radio.stop(); e.preventDefault(); return; }
    if ((k === KEY.BACK || k === KEY.ESC || (k === KEY.BACKSPACE && !(document.activeElement && document.activeElement.tagName === 'INPUT')))) {
      if (document.activeElement && document.activeElement.tagName === 'INPUT') { Nav.handle(e); e.preventDefault(); return; }
      e.preventDefault();
      onBack();
      return;
    }
    if (U.$('#modal').classList.contains('hidden') && cur && cur.key && cur.key(e)) { e.preventDefault(); return; }
    if (Kids.active() && (k === KEY.RED || k === KEY.BLUE || k === KEY.GREEN || k === KEY.YELLOW)) { e.preventDefault(); return; }
    if (k === KEY.RED) { api.go('home'); e.preventDefault(); return; }
    if (k === KEY.BLUE) { api.go('matches'); e.preventDefault(); return; }
    if (k === KEY.GREEN && !inInput) { api.go('search'); e.preventDefault(); return; }
    if (Nav.handle(e)) e.preventDefault();
  }

  function clock() {
    var d = new Date();
    U.$('#clock-time').textContent = U.time(d);
    U.$('#clock-date').textContent = U.dateLong(d);
    miniInfo();
  }

  /* Next prayer and the temperature next to the clock. */
  function miniInfo() {
    Promise.all([Daily.prayer(), Daily.weather()]).then(function (r) {
      var n = Daily.nextPrayer(r[0]), w = r[1];
      var parts = [];
      if (n) parts.push('<span>' + ICONS.icon('mosque') + U.esc(n.name + ' ' + U.time(n.at)) + '</span>');
      if (w) parts.push('<span>' + ICONS.icon(w.icon) + w.temp + '°</span>');
      U.$('#mini-info').innerHTML = parts.join('');
    }).catch(function () {});
  }

  var tickerAnim = null;
  function runTicker(html, isAds) {
    var box = U.$('#ticker-text');
    var bar = U.$('#ticker');
    if (tickerLast && tickerLast.html === html && tickerLast.isAds === !!isAds) return;
    bar.classList.toggle('ads', !!isAds);
    U.$('.ticker-label', bar).innerHTML = isAds ? ICONS.icon('bell') + ' ' + U.esc(Ads.cfg().label) : 'آخر الأخبار';
    box.innerHTML = html;
    if (tickerAnim) tickerAnim.cancel();
    var w = box.scrollWidth, track = box.parentNode.clientWidth;
    if (box.animate) {
      var duration = Math.max(isAds ? 20000 : 30000, (w + track) * (isAds ? Ads.speedFactor() : 14));
      // Text moves to the right (Arabic reading order) and starts with the first item visible.
      tickerAnim = box.animate([{ transform: 'translateX(' + (-w) + 'px)' }, { transform: 'translateX(' + track + 'px)' }],
        { duration: duration, iterations: Infinity, delay: -duration * track / (w + track) });
    }
    tickerLast = { html: html, isAds: isAds, pos: '' };
  }

  /* Some TVs stop an endless animation after the page has been covered (player, screen off).
     Every 20 seconds, check that the text moved and start it again if it did not. */
  var tickerLast = null;
  setInterval(function () {
    var box = U.$('#ticker-text'), bar = U.$('#ticker');
    if (!box || !tickerLast || !bar.offsetParent || document.hidden) return;
    var pos = getComputedStyle(box).transform;
    if (tickerLast.pos && pos === tickerLast.pos) runTicker(tickerLast.html, tickerLast.isAds);
    else if (tickerLast) tickerLast.pos = pos;
  }, 20000);

  var tickerRequest = 0;
  function newsTicker() {
    var requested = ++tickerRequest;
    Promise.all([News.loadAll().catch(function () { return []; }), News.mediaUpdates().catch(function () { return []; })]).then(function (lists) {
      var items = lists[1].concat(lists[0]);
      if (requested !== tickerRequest) return;
      if (!items.length) { runTicker('مفيش أخبار دلوقتي. تقدر تراجع مصادر الأخبار من الإعدادات.', false); return; }
      runTicker(items.slice(0, 15).map(function (n) {
        return '<span style="margin:0 34px">' + U.esc(n.title) + ' <span class="muted small">(' + U.esc(n.source) + ')</span></span><span class="tdot"></span>';
      }).join(''), false);
    }, function () {
      if (requested !== tickerRequest) return;
      if (window.__SOBHY_STORE) {
        runTicker('استخدم الأسهم للتنقل، وOK للاختيار، وزر الرجوع للعودة.', false);
        U.$('.ticker-label', U.$('#ticker')).textContent = 'دليل الاستخدام';
        return;
      }
      runTicker('تعذّر تحميل الأخبار دلوقتي. هحاول تاني بعد شوية.', false);
    });
  }

  /* The bottom bar shows the news, or the owner's ads when switched to ads in Settings. */
  function ticker() {
    var requested = ++tickerRequest;
    if (Ads.cfg().mode === 'news') return newsTicker();
    Ads.current().then(function (ads) {
      if (requested !== tickerRequest) return;
      if (!ads.length) return newsTicker();
      newAdCheck(ads);
      runTicker(ads.map(function (t) { return '<span class="ad-item">' + U.esc(t) + '</span><span class="ad-sep">' + ICONS.icon('star') + '</span>'; }).join(''), true);
    });
  }
  api.refreshTicker = ticker;

  /* A new ad: the bar's label blinks for a minute and a small card says so. The first time the
     app runs, the ads already there count as seen. */
  function newAdCheck(ads) {
    var seen;
    try { seen = JSON.parse(localStorage.getItem('sobhy_ads_seen') || 'null'); } catch (e) { seen = null; }
    var fresh = seen ? ads.filter(function (t) { return seen.indexOf(t) < 0; }) : [];
    try { localStorage.setItem('sobhy_ads_seen', JSON.stringify(ads.slice(0, 50))); } catch (e) { /* ignore */ }
    if (!fresh.length) return;
    var bar = U.$('#ticker');
    bar.classList.add('ad-new');
    clearTimeout(newAdCheck.t);
    newAdCheck.t = setTimeout(function () { bar.classList.remove('ad-new'); }, 60000);
    var pop = U.$('#ad-pop');
    if (!pop) { pop = h('<div id="ad-pop" class="off"></div>'); document.body.appendChild(pop); }
    pop.innerHTML = '<div class="ap-head">' + ICONS.icon('bell') + ' ' + (fresh.length > 1 ? 'فيه ' + fresh.length + ' إعلانات جديدة' : 'فيه إعلان جديد') + '</div><div class="ap-text">' + U.esc(fresh[0]) + '</div>';
    setTimeout(function () { pop.classList.remove('off'); }, 30);
    clearTimeout(newAdCheck.p);
    newAdCheck.p = setTimeout(function () { pop.classList.add('off'); }, 9000);
  }

  function registerKeys() {
    try {
      var keys = ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaFastForward', 'MediaRewind',
        'ChannelUp', 'ChannelDown', 'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue', 'Info', 'PreviousChannel', 'Tools',
        '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
      keys.forEach(function (k) { try { tizen.tvinputdevice.registerKey(k); } catch (e) { /* ignore */ } });
    } catch (e) { /* not a TV */ }
  }

  /* Rebuilds the shell after a theme change, keeping the user on the same screen. */
  api.rebuild = function (screen) {
    buildSidebar();
    api.go(screen || curName);
  };

  api.start = function () {
    registerKeys();
    Theme.apply();
    Kids.apply();
    Player.init();
    buildSidebar();
    Devotional.begin();
    clock();
    setInterval(clock, 10000);
    document.addEventListener('keydown', onKey);
    // Leaving the app (Home, another app): stop what plays, so the subscription's single connection
    // is free when the app opens again, and nothing plays unseen.
    var leave = function () {
      api.releaseMediaModal();
      try { if (Player.isOpen()) Player.close(); } catch (e) { /* ignore */ }
      try { if (Radio.playing() || Radio.loading()) Radio.stop(); } catch (e) { /* ignore */ }
      try { Devotional.stop(); } catch (e) { /* ignore */ }
      try { Trailer.silence(); } catch (e) { /* ignore */ }
    };
    document.addEventListener('visibilitychange', function () { if (document.hidden) leave(); });
    window.addEventListener('pagehide', leave);
    window.addEventListener('beforeunload', leave);
    Net.init().then(function () {
      api.go('home');
      ticker();
      Follow.start();
      Promo.start();
      if (!window.__SOBHY_STORE) PhoneRemote.start();
      miniInfo();
      setInterval(ticker, 15000);
      Ads.shareWithPhone();
      // When the service comes up later, start what needs it.
      Net.onProxy(function () { PhoneRemote.start(); Ads.shareWithPhone(); if (curName === 'settings' && Screens.settings.build) { try { Screens.settings.build(); } catch (e) { /* ignore */ } } if (curName === 'account') api.go('account'); });
    });
  };

  api.current = function () { return curName; };
  api.handleKey = onKey;
  return api;
})();

// The standalone TV app loads these files after the page has loaded, so start at once there.
if (window.__SOBHY_STANDALONE && document.readyState === 'complete') App.start();
else window.addEventListener('load', function () { App.start(); });
