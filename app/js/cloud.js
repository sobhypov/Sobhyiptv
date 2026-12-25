/*
 * SobhyIPTV cloud link: activation codes, lock when the period ends, owner's messages and ads,
 * watch-time stats, rating and "contact support". Talks to the owner's Supabase project with its
 * public anon key only. Does nothing at all until js/cloud-config.js holds a project address.
 * Hooks into the app at run time (App.go, Ads.current, settings), so other files stay as they are.
 */
var Cloud = (function () {
  var CFG = window.SOBHY_CLOUD || {};
  var K = { dev: 'sobhy_cloud_dev', st: 'sobhy_cloud_state', ack: 'sobhy_cloud_ack', pend: 'sobhy_cloud_min' };
  var OFFLINE_DAYS = 7, SYNC_MS = 60000;
  var VERSION = (function () { try { var s = document.querySelector('script[src*="app.js?v="]'); return s ? s.src.split('v=')[1] : ''; } catch (e) { return ''; } })();
  var api = {}, dev = null, st = null, lockEl = null, panel = null, msgQ = [], msgEl = null, typed = '', busy = false, lastErr = '';

  function enabled() { return !!(CFG.url && CFG.anonKey); }
  function load(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmtCode(c) { return String(c || '').replace(/(\d{4})(?=\d)/g, '$1-'); }
  function fmtDate(d) {
    var m = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    d = new Date(d); return d.getDate() + ' ' + m[d.getMonth()] + ' ' + d.getFullYear();
  }
  function shortId() { return (st && st.short) || String(dev && dev.id || '').replace(/-/g, '').slice(0, 6).toUpperCase(); }

  function rpc(fn, body, timeout) {
    return new Promise(function (res, rej) {
      var x = new XMLHttpRequest();
      x.open('POST', CFG.url.replace(/\/$/, '') + '/rest/v1/rpc/' + fn);
      x.setRequestHeader('Content-Type', 'application/json');
      x.setRequestHeader('apikey', CFG.anonKey);
      x.setRequestHeader('Authorization', 'Bearer ' + CFG.anonKey);
      x.timeout = timeout || 15000;
      x.onload = function () {
        var j = null; try { j = JSON.parse(x.responseText); } catch (e) { /* ignore */ }
        if (x.status >= 200 && x.status < 300) res(j); else rej(new Error(j && j.message === 'bad_device' ? j.message : 'HTTP ' + x.status));
      };
      x.onerror = function () { rej(new Error('network')); };
      x.ontimeout = function () { rej(new Error('timeout')); };
      x.send(JSON.stringify(body || {}));
    });
  }
  function randomSecret() {
    var a = new Uint8Array(24), s = '';
    try { (window.crypto || window.msCrypto).getRandomValues(a); } catch (e) { for (var i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256); }
    for (var j = 0; j < a.length; j++) s += ('0' + a[j].toString(16)).slice(-2);
    return s;
  }
  function model() {
    try { return webapis.productinfo.getRealModel(); } catch (e) { /* not available in TizenBrew pages */ }
    var m = navigator.userAgent.match(/SMART-TV.*?Tizen\s*([\d.]+)/i);
    return m ? 'Tizen ' + m[1] : navigator.platform;
  }

  // ------------------------------------------------------------ state
  /* What the TV may do now: ok | need | expired | revoked | offline */
  function state() {
    if (!enabled()) return 'ok';
    if (!st || !st.license) return 'need';
    var l = st.license;
    if (l.state === 'none') return 'need';
    if (l.state === 'revoked') return 'revoked';
    if (l.state === 'expired') return 'expired';
    var now = Date.now();
    // Server time moved on by the local clock; a clock set back can't buy time.
    var eff = st.serverNow + Math.max(0, now - st.syncedAt);
    if (l.expires_at && eff > new Date(l.expires_at).getTime()) return 'expired';
    if (now < st.syncedAt - 3600000 || now - st.syncedAt > OFFLINE_DAYS * 86400000) return 'offline';
    return 'ok';
  }
  api.state = state;
  api.license = function () { return st && st.license; };
  api.allowed = function (feature) {
    var f = st && st.license && st.license.features;
    return !(f && f[feature] === false);
  };
  api.support = function () { return (st && st.support) || {}; };

  function keep(r) {
    st = {
      license: r.license, serverNow: new Date(r.now).getTime(), syncedAt: Date.now(),
      short: r.device && r.device.short, token: r.device && r.device.support_token,
      support: r.support || (st && st.support) || {}, lockText: r.lock_text || (st && st.lockText) || '',
      ads: (r.ads || []).map(function (a) { return String(a.text || '').slice(0, 220); }).filter(Boolean)
    };
    save(K.st, st);
  }

  // ------------------------------------------------------------ sync
  function ensureDevice() {
    if (dev && dev.id) return Promise.resolve(dev);
    dev = load(K.dev);
    if (dev && dev.id && dev.secret) return Promise.resolve(dev);
    var secret = randomSecret();
    return rpc('device_register', { p_secret: secret, p_platform: 'tizen', p_model: model(), p_version: VERSION }).then(function (r) {
      dev = { id: r.id, secret: secret }; save(K.dev, dev); return dev;
    });
  }
  function sync() {
    if (!enabled() || busy) return Promise.resolve();
    busy = true;
    var pend = Math.min(15, load(K.pend) || 0);
    return ensureDevice().then(function () {
      return rpc('device_sync', { p_id: dev.id, p_secret: dev.secret, p_version: VERSION, p_minutes: pend, p_last_msg: load(K.ack) || 0 });
    }).then(function (r) {
      busy = false; lastErr = '';
      save(K.pend, Math.max(0, (load(K.pend) || 0) - pend));
      var adsBefore = JSON.stringify((st && st.ads) || []);
      keep(r);
      applyFeatures();
      if (JSON.stringify(st.ads) !== adsBefore) { try { App.refreshTicker(); } catch (e) { /* ignore */ } }
      (r.messages || []).forEach(function (m) { if (!msgQ.some(function (x) { return x.id === m.id; })) msgQ.push(m); });
      check();
      nextMsg();
    }, function (e) {
      busy = false; lastErr = e && e.message;
      if (lastErr === 'bad_device') { localStorage.removeItem(K.dev); dev = null; } // removed from the dashboard: register again
      check();
    });
  }

  /* One minute of watching counts when the player or the radio is on and the TV isn't locked. */
  function tick() {
    if (state() !== 'ok' || document.hidden) return;
    var on = false;
    try { on = (typeof Player !== 'undefined' && Player.isOpen && Player.isOpen()) || (typeof Radio !== 'undefined' && Radio.playing && Radio.playing()); } catch (e) { /* ignore */ }
    if (!on) {
      var media = document.querySelectorAll('video,audio');
      for (var i = 0; i < media.length; i++) if (!media[i].paused && !media[i].ended && media[i].readyState > 2) on = true;
    }
    if (on) save(K.pend, Math.min(240, (load(K.pend) || 0) + 1));
  }

  // ------------------------------------------------------------ features
  var FEAT_SCREENS = { live: ['live'], vod: ['vod'], series: ['series'], library: ['library'], matches: ['matches'], tables: ['tables'], radio: ['radio'], news: ['news'], free: ['free'] };
  function hiddenScreens() {
    var out = [];
    Object.keys(FEAT_SCREENS).forEach(function (f) { if (!api.allowed(f)) out = out.concat(FEAT_SCREENS[f]); });
    return out;
  }
  function applyFeatures() {
    var css = hiddenScreens().map(function (s) { return '.nav-item[data-screen="' + s + '"]'; }).join(',');
    var el = document.getElementById('cloud-feat-css');
    if (!el) { el = document.createElement('style'); el.id = 'cloud-feat-css'; document.head.appendChild(el); }
    el.textContent = css ? css + '{display:none!important}' : '';
    try { if (hiddenScreens().indexOf(App.current()) >= 0) App.go('home'); } catch (e) { /* ignore */ }
  }

  // ------------------------------------------------------------ lock screen
  var CSS = '' +
    '#cloud-lock,#cloud-panel{position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 70% 20%,rgba(229,9,20,.25),transparent 55%),#06080e;color:#fff;font-family:inherit;direction:rtl}' +
    '#cloud-panel{z-index:8990;background:rgba(6,8,14,.92)}' +
    '.cl-box{width:1180px;max-width:92vw;display:flex;gap:60px;align-items:center}' +
    '.cl-main{flex:1}' +
    '.cl-brand{font-size:40px;font-weight:800;margin-bottom:10px}.cl-brand b{color:var(--ac,#e50914)}' +
    '.cl-title{font-size:46px;font-weight:800;margin:0 0 10px}' +
    '.cl-sub{font-size:27px;color:#b8c0d0;margin:0 0 30px;line-height:1.5}' +
    '.cl-code{display:flex;gap:18px;direction:ltr;justify-content:flex-end;margin-bottom:18px}' +
    '.cl-grp{display:flex;gap:8px}' +
    '.cl-d{width:62px;height:84px;border-radius:14px;background:rgba(255,255,255,.08);border:2px solid rgba(255,255,255,.15);display:flex;align-items:center;justify-content:center;font-size:46px;font-weight:800}' +
    '.cl-d.cur{border-color:var(--ac,#e50914);box-shadow:0 0 0 4px rgba(229,9,20,.25)}' +
    '.cl-keys{font-size:23px;color:#8f9ab0;margin-bottom:10px}.cl-keys b{color:#fff;background:rgba(255,255,255,.12);padding:2px 12px;border-radius:8px;margin:0 4px}' +
    '.cl-err{font-size:26px;color:#ff7b84;min-height:40px}' +
    '.cl-side{width:360px;text-align:center;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);border-radius:24px;padding:28px}' +
    '.cl-side .qr{background:#fff;border-radius:16px;padding:12px;width:240px;height:240px;margin:0 auto 14px}.cl-side .qr svg{width:100%;height:100%}' +
    '.cl-side .lbl{font-size:22px;color:#b8c0d0}.cl-side .big{font-size:30px;font-weight:800;direction:ltr;margin:6px 0}' +
    '.cl-dev{font-size:24px;color:#8f9ab0;margin-top:18px}.cl-dev b{color:#fff;direction:ltr;display:inline-block}' +
    '.cl-stars{font-size:96px;letter-spacing:12px;margin:10px 0 20px;direction:rtl}.cl-stars i{font-style:normal;color:rgba(255,255,255,.18)}.cl-stars i.on{color:#fbbf24}' +
    '.cl-info{font-size:28px;line-height:1.9;margin-bottom:20px}.cl-info b{color:#fff}.cl-info span{color:#9aa4b8}' +
    '.cl-btn{display:inline-block;font-size:27px;font-weight:700;padding:14px 34px;border-radius:14px;background:rgba(255,255,255,.1);margin-left:14px}' +
    '.cl-btn.on{background:var(--ac,#e50914)}' +
    '#cloud-msg{position:fixed;z-index:8995;left:50%;top:50%;transform:translate(-50%,-50%);width:1000px;max-width:90vw;background:#141a28;border:2px solid var(--ac,#e50914);border-radius:26px;padding:40px 46px;color:#fff;direction:rtl;box-shadow:0 30px 90px rgba(0,0,0,.7)}' +
    '#cloud-msg .mh{font-size:24px;color:var(--ac,#e50914);font-weight:800;margin-bottom:8px}#cloud-msg h2{font-size:40px;margin:0 0 14px}#cloud-msg p{font-size:30px;line-height:1.6;margin:0 0 26px;white-space:pre-wrap}' +
    '#cloud-msg .ok{display:inline-block;font-size:26px;font-weight:700;padding:12px 40px;border-radius:14px;background:var(--ac,#e50914)}';

  function css() {
    if (document.getElementById('cloud-css')) return;
    var s = document.createElement('style'); s.id = 'cloud-css'; s.textContent = CSS; document.head.appendChild(s);
  }
  function qr(url) {
    try { var q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createSvgTag({ cellSize: 6, margin: 1, scalable: true }); } catch (e) { return ''; }
  }
  function supportUrl() {
    if (!CFG.supportPage || !dev || !st || !st.token) return '';
    return CFG.supportPage + '#d=' + dev.id + '&t=' + st.token;
  }
  function sideHtml() {
    var sp = api.support(), u = supportUrl();
    var wa = sp.whatsapp || sp.phone;
    return '<div class="cl-side">' + (u ? '<div class="qr">' + qr(u) + '</div><div class="lbl">امسح الكود بالموبايل للتواصل مع الدعم الفني</div>' : '') +
      (wa ? '<div class="lbl" style="margin-top:16px">' + esc(sp.name || 'الدعم الفني') + '</div><div class="big">' + esc(wa) + '</div>' : '') +
      (sp.text ? '<div class="lbl">' + esc(sp.text) + '</div>' : '') + '</div>';
  }
  function codeBoxes() {
    var h = '';
    for (var g = 0; g < 3; g++) {
      h += '<div class="cl-grp">';
      for (var i = 0; i < 4; i++) { var n = g * 4 + i; h += '<div class="cl-d' + (n === typed.length ? ' cur' : '') + '">' + (typed.charAt(n) || '') + '</div>'; }
      h += '</div>';
    }
    return h;
  }
  function lockTexts(s) {
    var sp = api.support();
    if (s === 'expired') return ['اشتراكك في البرنامج خلص', (st && st.lockText) || 'كلّم الدعم الفني علشان تجدد، وبعدين ادخل الكود الجديد هنا.'];
    if (s === 'revoked') return ['الاشتراك ده موقوف', 'كلّم ' + (sp.name || 'الدعم الفني') + ' علشان تعرف السبب.'];
    if (s === 'offline') return ['البرنامج محتاج إنترنت', 'التليفزيون ما اتصلش بالإنترنت من فترة. وصّله بالإنترنت وهيفتح لوحده.'];
    return ['تفعيل SobhyIPTV', 'ادخل كود التفعيل اللي وصلك (12 رقم) بأرقام الريموت.'];
  }
  function renderLock(err) {
    var s = state(), t = lockTexts(s);
    lockEl.innerHTML = '<div class="cl-box"><div class="cl-main"><div class="cl-brand"><img src="brand.svg?v=2.9.2" style="vertical-align:middle;height:70px;margin:0 16px" alt="">Sobhy<b>IPTV</b></div>' +
      '<h1 class="cl-title">' + esc(t[0]) + '</h1><p class="cl-sub">' + esc(t[1]) + '</p>' +
      (s !== 'offline' ? '<div class="cl-code">' + codeBoxes() + '</div>' +
        '<div class="cl-keys">الأرقام من الريموت · <b>◀</b> يمسح رقم · <b>OK</b> تفعيل</div>' : '') +
      '<div class="cl-err">' + esc(err || '') + '</div>' +
      '<div class="cl-dev">الأزرق لإعادة الاتصال · رقم التليفزيون: <b>' + esc(shortId() || '—') + '</b></div></div>' + sideHtml() + '</div>';
  }
  var ERRORS = {
    not_found: 'الكود ده غلط. راجعه وجرّب تاني.', in_use: 'الكود ده شغال على تليفزيون تاني.', revoked: 'الكود ده موقوف.',
    expired: 'الكود ده مدته خلصت.', wait: 'جربت كتير. استنى ساعة وجرّب تاني.', network: 'مفيش اتصال بالسيرفر. اتأكد من الإنترنت.'
  };
  function activate(onDone) {
    if (typed.length !== 12) return renderAny('لازم الكود يبقى 12 رقم.');
    renderAny('بفعّل الكود...');
    ensureDevice().then(function () {
      return rpc('device_activate', { p_id: dev.id, p_secret: dev.secret, p_code: typed });
    }).then(function (r) {
      if (!r || !r.ok) { renderAny(ERRORS[r && r.error] || 'مقدرتش أفعّل الكود.'); return; }
      typed = '';
      return sync().then(function () { if (state() !== 'ok') return renderAny('اضغط الأزرق لتحديث حالة التفعيل'); U && U.toast && U.toast('البرنامج اتفعّل. استمتع بالمشاهدة'); if (onDone) onDone(); });
    }).catch(function (e) { renderAny(ERRORS[e && e.message] || ERRORS.network); });
  }
  function renderAny(err) { if (lockEl) renderLock(err); else if (panel && panel.mode === 'code') renderCode(err); }

  function lock() {
    css();
    if (!lockEl) {
      lockEl = document.createElement('div'); lockEl.id = 'cloud-lock'; document.body.appendChild(lockEl);
      try { if (Player.isOpen()) Player.close(); } catch (e) { /* ignore */ }
      try { if (Radio.playing() || Radio.loading()) Radio.stop(); } catch (e) { /* ignore */ }
      try { Trailer.silence(); } catch (e) { /* ignore */ }
      closePanel();
    }
    if (App.releaseMediaModal) App.releaseMediaModal();
    renderLock(lastErr === 'network' ? ERRORS.network : lastErr === 'timeout' ? 'انتهت مهلة الاتصال' :
      lastErr ? 'تعذر الاتصال بخدمة التفعيل ' + (/^HTTP [0-9]+$/.test(lastErr) ? lastErr : '') : '');
  }
  function unlock() { if (lockEl) { lockEl.remove(); lockEl = null; typed = ''; } }
  function check() { if (state() === 'ok') unlock(); else lock(); }

  function digitKey(e) {
    var k = e.keyCode;
    if (k >= 48 && k <= 57) return String(k - 48);
    if (k >= 96 && k <= 105) return String(k - 96);
    return null;
  }
  function exitApp() { try { tizen.application.getCurrentApplication().exit(); } catch (e) { /* not a TV */ } }

  // ------------------------------------------------------------ panels opened from settings
  function openPanel(mode, extra) {
    css(); closePanel();
    panel = { mode: mode, el: document.createElement('div'), rating: 0, focus: 0 };
    for (var k in extra) panel[k] = extra[k];
    panel.el.id = 'cloud-panel'; document.body.appendChild(panel.el);
    ({ account: renderAccount, support: renderSupport, code: renderCode })[mode]();
  }
  function closePanel() { if (panel) { panel.el.remove(); panel = null; typed = ''; } }
  function renderAccount() {
    var l = api.license() || {}, s = state();
    var stTxt = s === 'ok' ? (l.expires_at ? 'شغال لحد ' + fmtDate(l.expires_at) : 'شغال مدى الحياة') : lockTexts(s)[0];
    var plan = { month: 'شهري', year: 'سنوي', custom: 'مدة خاصة', lifetime: 'مدى الحياة' }[l.plan] || '—';
    panel.el.innerHTML = '<div class="cl-box"><div class="cl-main"><div class="cl-brand"><img src="brand.svg?v=2.9.2" style="vertical-align:middle;height:70px;margin:0 16px" alt="">Sobhy<b>IPTV</b></div><h1 class="cl-title">الاشتراك في البرنامج</h1>' +
      '<div class="cl-info"><span>الحالة:</span> <b>' + esc(stTxt) + '</b><br><span>نوع الاشتراك:</span> <b>' + esc(plan) + '</b><br>' +
      (l.customer ? '<span>باسم:</span> <b>' + esc(l.customer) + '</b><br>' : '') +
      '<span>الأزرق لإعادة الاتصال · رقم التليفزيون:</span> <b style="direction:ltr;display:inline-block">' + esc(shortId()) + '</b></div>' +
      '<span class="cl-btn' + (panel.focus === 0 ? ' on' : '') + '">ادخل كود تجديد</span><span class="cl-btn' + (panel.focus === 1 ? ' on' : '') + '">رجوع</span>' +
      '</div>' + sideHtml() + '</div>';
  }
  function renderCode(err) {
    panel.el.innerHTML = '<div class="cl-box"><div class="cl-main"><div class="cl-brand"><img src="brand.svg?v=2.9.2" style="vertical-align:middle;height:70px;margin:0 16px" alt="">Sobhy<b>IPTV</b></div><h1 class="cl-title">كود تجديد</h1>' +
      '<p class="cl-sub">ادخل الكود الجديد. لو اشتراكك لسه شغال، المدة الجديدة بتتزوّد على اللي فاضل.</p>' +
      '<div class="cl-code">' + codeBoxes() + '</div><div class="cl-keys">الأرقام من الريموت · <b>◀</b> يمسح رقم · <b>OK</b> تفعيل · <b>رجوع</b> خروج</div>' +
      '<div class="cl-err">' + esc(err || '') + '</div></div>' + sideHtml() + '</div>';
  }
  function renderSupport(note) {
    var stars = '';
    for (var i = 1; i <= 5; i++) stars += '<i class="' + (i <= panel.rating ? 'on' : '') + '">★</i>';
    panel.el.innerHTML = '<div class="cl-box"><div class="cl-main"><div class="cl-brand"><img src="brand.svg?v=2.9.2" style="vertical-align:middle;height:70px;margin:0 16px" alt="">Sobhy<b>IPTV</b></div><h1 class="cl-title">التواصل مع الدعم الفني</h1>' +
      '<p class="cl-sub">قيّم البرنامج بالأسهم واضغط OK. ولو عندك رأي أو مشكلة، امسح الكود بالموبايل واكتبها، وسيب رقمك لو حابب نرجعلك.</p>' +
      '<div class="cl-stars">' + stars + '</div><div class="cl-keys"><b>◀ ▶</b> التقييم · <b>OK</b> ابعت · <b>رجوع</b> خروج</div>' +
      '<div class="cl-err" style="color:#86efac">' + esc(note || '') + '</div></div>' + sideHtml() + '</div>';
  }
  function sendRating() {
    if (!panel.rating) return renderSupport('اختار عدد النجوم الأول.');
    ensureDevice().then(function () {
      return rpc('device_feedback', { p_id: dev.id, p_secret: dev.secret, p_rating: panel.rating, p_consent: false });
    }).then(function (r) {
      if (panel && panel.mode === 'support') renderSupport(r && r.ok ? 'شكراً، تقييمك وصل.' : 'بعت تقييمات كتير النهارده، جرّب بكرة.');
    }, function () { if (panel) renderSupport('مفيش اتصال دلوقتي، جرّب بعد شوية.'); });
  }
  api.openAccount = function () { if (enabled()) openPanel('account'); };
  api.openSupport = function () { if (enabled()) openPanel('support'); };

  // ------------------------------------------------------------ messages from the owner
  function nextMsg() {
    if (msgEl || !msgQ.length || lockEl) return;
    var m = msgQ.shift();
    css();
    msgEl = document.createElement('div'); msgEl.id = 'cloud-msg'; msgEl._id = m.id;
    msgEl.innerHTML = '<div class="mh">رسالة من ' + esc(api.support().name || 'الدعم الفني') + '</div>' + (m.title ? '<h2>' + esc(m.title) + '</h2>' : '') +
      '<p>' + esc(m.body) + '</p><span class="ok">تمام</span>';
    document.body.appendChild(msgEl);
  }
  function closeMsg() {
    if (!msgEl) return;
    save(K.ack, Math.max(load(K.ack) || 0, msgEl._id));
    msgEl.remove(); msgEl = null;
    setTimeout(nextMsg, 400);
  }

  // ------------------------------------------------------------ keys (before the app sees them)
  function onKey(e) {
    var k = e.keyCode, d = digitKey(e), stop = function () { e.preventDefault(); e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); };
    if (lockEl) {
      stop();
      if (k === KEY.BLUE) { renderLock('جاري الاتصال…'); sync(); return; }
      if (state() === 'offline') { if (k === KEY.BACK) exitApp(); return; }
      if (d !== null && typed.length < 12) { typed += d; renderLock(); if (typed.length === 12) activate(); }
      else if (k === KEY.LEFT || k === KEY.BACKSPACE || k === 403) { typed = typed.slice(0, -1); renderLock(); }
      else if (k === KEY.ENTER) activate();
      else if (k === KEY.BACK) { if (typed) { typed = ''; renderLock(); } else exitApp(); }
      return;
    }
    if (msgEl) { if (k === KEY.ENTER || k === KEY.BACK || k === KEY.ESC) closeMsg(); stop(); return; }
    if (!panel) return;
    stop();
    if (k === KEY.BACK || k === KEY.ESC) { if (panel.mode === 'code') openPanel('account'); else closePanel(); return; }
    if (panel.mode === 'account') {
      if (k === KEY.LEFT || k === KEY.RIGHT) { panel.focus = 1 - panel.focus; renderAccount(); }
      else if (k === KEY.ENTER) { if (panel.focus === 0) openPanel('code'); else closePanel(); }
    } else if (panel.mode === 'code') {
      if (d !== null && typed.length < 12) { typed += d; renderCode(); if (typed.length === 12) activate(function () { openPanel('account'); }); }
      else if (k === KEY.LEFT || k === KEY.BACKSPACE || k === 403) { typed = typed.slice(0, -1); renderCode(); }
      else if (k === KEY.ENTER) activate(function () { openPanel('account'); });
    } else if (panel.mode === 'support') {
      // Arabic layout: the first star is on the right, so Left adds a star.
      if (k === KEY.LEFT) { panel.rating = Math.min(5, panel.rating + 1); renderSupport(); }
      else if (k === KEY.RIGHT) { panel.rating = Math.max(0, panel.rating - 1); renderSupport(); }
      else if (d !== null && +d >= 1 && +d <= 5) { panel.rating = +d; renderSupport(); }
      else if (k === KEY.ENTER) sendRating();
    }
  }

  // ------------------------------------------------------------ hooks into the app
  function hook() {
    // Screens the customer's code doesn't include can't be opened.
    var go = App.go;
    App.go = function (name, params) {
      if (state() === 'ok' && hiddenScreens().indexOf(name) >= 0) { name = 'home'; params = {}; }
      return go.call(App, name, params);
    };
    // The owner's ads come first in the bottom bar, and switch it to ads while there are any.
    if (typeof Ads !== 'undefined') {
      var cur = Ads.current, cfg = Ads.cfg;
      Ads.current = function () {
        return cur.call(Ads).then(function (list) {
          var mine = (st && st.ads) || [], seen = {}, out = [];
          mine.concat(list || []).forEach(function (t) { if (t && !seen[t]) { seen[t] = 1; out.push(t); } });
          return out;
        });
      };
      Ads.cfg = function () {
        var c = cfg.call(Ads);
        if (st && st.ads && st.ads.length && c.mode !== 'ads') { var o = {}; for (var x in c) o[x] = c[x]; o.mode = 'ads'; return o; }
        return c;
      };
    }
    // Two rows in Settings, under the account tab.
    var S = Screens.settings;
    if (S && S.build) {
      var build = S.build;
      S.build = function () {
        var r = build.apply(this, arguments);
        try {
          var self = this, l = api.license() || {}, s = state();
          var sec = self.section('الحساب: التفعيل والدعم الفني');
          var first = self.inner.querySelector('.sec[data-g="account"]');
          if (first && first !== sec && first.nextSibling) self.inner.insertBefore(sec, first.nextSibling);
          var val = s === 'ok' ? (l.expires_at ? 'شغال لحد ' + fmtDate(l.expires_at) : 'شغال') : lockTexts(s)[0];
          self.row(sec, 'الاشتراك في البرنامج', val, function () { api.openAccount(); });
          self.row(sec, 'التواصل مع الدعم الفني وتقييم البرنامج', '›', function () { api.openSupport(); });
          if (self.show && self.group) self.show(self.group);
        } catch (e) { /* ignore */ }
        return r;
      };
    }
  }

  api.start = function () {
    if (!enabled()) return;
    dev = load(K.dev); st = load(K.st);
    hook();
    window.addEventListener('keydown', onKey, true);
    applyFeatures();
    check();
    sync();
    setInterval(sync, SYNC_MS);
    setInterval(tick, 60000);
    setInterval(check, 30000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) sync(); });
  };
  api.viewerBackup = function (viewer, payload) {
    if (!dev || !dev.id || !dev.secret || state() !== 'ok') return Promise.reject(Error('inactive'));
    return rpc('sobhy_viewer_backup', { p_id:dev.id, p_secret:dev.secret, p_version:VERSION,
      p_viewer:viewer, p_payload:payload });
  };
  api.syncNow = sync;
  return api;
})();

// TizenBrew page: start after load. Standalone app: scripts arrive after load, so start now.
if (document.readyState === 'complete') setTimeout(function () { Cloud.start(); }, 0);
else window.addEventListener('load', function () { setTimeout(function () { Cloud.start(); }, 0); });
