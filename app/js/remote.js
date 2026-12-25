/*
 * Phone as a remote: the service's page on port 8086 (PIN once per phone) sends presses and text;
 * the app picks them up here with a long poll and handles them like the TV remote.
 */
var PhoneRemote = (function () {
  var MAP = { up: KEY.UP, down: KEY.DOWN, left: KEY.LEFT, right: KEY.RIGHT, ok: KEY.ENTER, back: KEY.BACK, menu: KEY.TOOLS, play: KEY.PLAYPAUSE, stop: KEY.STOP,
    ff: KEY.FF, rw: KEY.RW, chup: KEY.CHUP, chdown: KEY.CHDOWN, red: KEY.RED, green: KEY.GREEN, yellow: KEY.YELLOW, blue: KEY.BLUE };
  var running = false, fails = 0;

  function press(code) {
    var ev = { keyCode: code, which: code, key: '', preventDefault: function () {}, stopPropagation: function () {}, fromPhone: true };
    App.handleKey(ev);
  }

  function volume(k) {
    try {
      var a = tizen.tvaudiocontrol;
      if (k === 'volup') a.setVolumeUp(); else if (k === 'voldown') a.setVolumeDown(); else a.setMute(!a.isMute());
    } catch (e) { U.toast('التحكم في الصوت من الموبايل مش متاح على التليفزيون ده'); }
  }

  function text(t) {
    var ae = document.activeElement;
    if (ae && ae.tagName === 'INPUT') {
      ae.value = t;
      try { ae.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) { /* old engines */ }
      return;
    }
    if (Player.isOpen()) Player.close();
    if (Details.isOpen()) Details.close(true);
    if (App.current() === 'search' && Screens.search.setQuery) Screens.search.setQuery(t);
    else App.go('search', { q: t });
    U.toast('بحث من الموبايل: ' + t);
  }

  function handle(ev) {
    if (ev.type === 'text') return text(ev.t);
    if (ev.type === 'ads') return Ads.fromPhone(ev);
    if (ev.type === 'keys') {
      var clean = function (k) { return String(k || '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 300); };
      if (clean(ev.tmdb)) Store.set('tmdbKey', clean(ev.tmdb));
      if (clean(ev.omdb)) Store.set('omdbKey', clean(ev.omdb));
      if (typeof Ratings !== 'undefined' && Ratings.reset) Ratings.reset();
      U.toast('وصلت مفاتيح التقييمات من الموبايل واتحفظت على التليفزيون');
      if (App.current() === 'settings') Screens.settings.build();
      return;
    }
    var k = ev.k;
    if (MAP[k]) return press(MAP[k]);
    if (/^\d$/.test(k)) return press(48 + Number(k));
    if (k === 'home') { if (Player.isOpen()) Player.close(); if (Details.isOpen()) Details.close(true); App.go('home'); return; }
    if (k === 'search') { if (Player.isOpen()) Player.close(); if (Details.isOpen()) Details.close(true); App.go('search'); return; }
    if (k === 'radio' || k === 'matches') { if (Player.isOpen()) Player.close(); if (Details.isOpen()) Details.close(true); App.go(k); return; }
    if (k === 'volup' || k === 'voldown' || k === 'mute') return volume(k);
  }

  function loop() {
    if (!Net.proxy) { running = false; return; }
    fetch(Net.proxy + '/remote-wait', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (evs) {
      fails = 0;
      (evs || []).forEach(function (ev) { try { handle(ev); } catch (e) { console.log(e); } });
      setTimeout(loop, 50);
    }, function () {
      fails++;
      setTimeout(loop, Math.min(30000, 2000 * fails));
    });
  }

  function start() { if (running) return; running = true; restoreTokens(); loop(); }

  /* Phones stay linked: the sign-ins live on the TV and go back to the service after a restart. */
  var TK = 'sobhy_remote_tokens', lastTk = '';
  function restoreTokens() {
    var saved = localStorage.getItem(TK);
    if (saved && Net.proxy) fetch(Net.proxy + '/remote-tokens', { method: 'POST', body: JSON.stringify({ tokens: JSON.parse(saved) }), headers: { 'Content-Type': 'text/plain' } }).catch(function () {});
    if (!restoreTokens.t) restoreTokens.t = setInterval(keepTokens, 20000);
    setTimeout(keepTokens, 3000);
  }
  function keepTokens() {
    if (!Net.proxy) return;
    Net.local('/remote-tokens', 4000).then(function (j) {
      var t = (j && j.tokens) || {};
      var saved = {};
      try { saved = JSON.parse(localStorage.getItem(TK) || '{}') || {}; } catch (e) { saved = {}; }
      Object.keys(t).forEach(function (k) { saved[k] = t[k]; });
      Object.keys(saved).forEach(function (k) { if (!(Number(saved[k]) > Date.now())) delete saved[k]; });
      var keys = Object.keys(saved);
      if (keys.length > 10) keys.slice(0, keys.length - 10).forEach(function (k) { delete saved[k]; });
      var s = JSON.stringify(saved);
      if (s !== lastTk) { lastTk = s; try { localStorage.setItem(TK, s); } catch (e) { /* ignore */ } }
    }, function () {});
  }

  /* Settings panel: QR to the remote page and the PIN. */
  function panel(parent) {
    var box = h('<div class="remote-panel panel"><div class="rp-qr"></div><div class="rp-txt"><b>تحكّم في التليفزيون من موبايلك</b>' +
      '<ol><li>وصّل الموبايل على نفس الواي فاي</li><li>صوّر الكود بالكاميرا</li><li>اكتب الرمز مرة واحدة بس. الموبايل بيفضل مربوط حتى لو قفلت التليفزيون</li><li>احفظ الصفحة على شاشة الموبايل الرئيسية (Add to Home Screen) علشان تفتحها بلمسة</li></ol>' +
      '<div class="rp-link muted"></div></div></div>');
    parent.appendChild(box);
    Net.local('/setup-info').then(function (inf) {
      var ip = (inf.ips && inf.ips[0]) || '';
      if (!ip) { U.$('.rp-link', box).textContent = 'مش لاقي عنوان التليفزيون على الشبكة.'; return; }
      var url = 'http://' + ip + ':' + inf.port + '/remote?pin=' + inf.pin;
      try {
        var q = qrcode(0, 'M'); q.addData(url); q.make();
        U.$('.rp-qr', box).innerHTML = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
      } catch (e) { /* no QR */ }
      U.$('.rp-link', box).innerHTML = 'أو افتح <b dir="ltr">http://' + U.esc(ip + ':' + inf.port) + '/remote</b> · الرمز <b>' + U.esc(inf.pin) + '</b>';
    }, function () { U.$('.rp-link', box).textContent = 'خدمة التطبيق مش شغالة، فالريموت مش متاح دلوقتي.'; });
    return box;
  }

  return { start: start, handle: handle, panel: panel };
})();
