/*
 * Ads ticker. The owner writes ads in Settings (behind its own PIN). They show at once on this TV,
 * and they reach every other TV that runs the app through ads.json in the app's public GitHub
 * repository, which every copy reads every 30 minutes. Ads are plain text only.
 */
var Ads = (function () {
  var REMOTE_DEFAULT = 'https://raw.githubusercontent.com/sobhypov/sobhyiptv/main/ads.json';
  var CACHE = 'lawhati_ads_remote';
  var remote = null, attempted = 0, attemptedUrl = '';

  function cfg() {
    var c = Store.get('adsCfg') || {};
    if (!c.scheduleVersion) { c.mode = 'auto'; c.scheduleVersion = 1; Store.set('adsCfg', c); }
    if (!c.mode) c.mode = 'auto';   // news | ads
    if (!c.speed) c.speed = 'normal';        // slow | normal | fast
    if (!c.url) c.url = REMOTE_DEFAULT;
    if (!c.label) c.label = 'إعلانات';
    return c;
  }
  function saveCfg(c) { Store.set('adsCfg', c); }

  function local() { return Store.get('adsLocal') || []; }
  function saveLocal(list) { Store.set('adsLocal', list.slice(0, 30)); }

  function clean(t) { return String(t == null ? '' : t).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220); }

  function parse(j) {
    var list = Array.isArray(j) ? j : (j && Array.isArray(j.ads) ? j.ads : []);
    return list.slice(0, 30).map(function (a) {
      if (typeof a === 'string') return { text: clean(a), on: true };
      return { text: clean(a && a.text), on: a && a.on !== false, from: String((a && a.from) || '').slice(0, 10), to: String((a && a.to) || '').slice(0, 10), startAt: String((a && a.startAt) || ''), duration: Math.max(1, Math.min(1440, Number(a && a.duration) || 1)) };
    }).filter(function (a) { return a.text; });
  }

  function loadRemote() {
    if (!remote) { try { remote = JSON.parse(localStorage.getItem(CACHE) || 'null'); } catch (e) { remote = null; } }
    var c = cfg();
    if (remote && remote.url === c.url && Date.now() - remote.at < 30000) return Promise.resolve(remote.ads);
    if (attemptedUrl === c.url && Date.now() - attempted < 30000) return Promise.resolve(remote && remote.url === c.url ? remote.ads : []);
    if (!/^https:\/\//i.test(c.url)) return Promise.resolve([]);
    attempted = Date.now(); attemptedUrl = c.url;
    return Net.text(c.url + (c.url.indexOf('?') < 0 ? '?' : '&') + 't=' + Math.floor(Date.now() / 30000), 15000).then(function (t) {
      var ads = parse(JSON.parse(t));
      remote = { url: c.url, at: Date.now(), ads: ads };
      try { localStorage.setItem(CACHE, JSON.stringify(remote)); } catch (e) { /* ignore */ }
      return ads;
    }).catch(function () { return remote && remote.url === c.url ? remote.ads : []; });
  }

  function live(a) {
    if (!a.on) return false;
    var d = U.ymd(new Date());
    var norm = function (s) { return String(s || '').replace(/-/g, ''); };
    if (a.from && norm(a.from) > d) return false;
    if (a.to && norm(a.to) < d) return false;
    return true;
  }

  function timed(a) {
    var minutes = Math.max(1, Math.min(1440, Number(a.duration) || 1));
    var at = Date.parse(a.startAt || '');
    if (!isFinite(at)) {
      var key = 'grinta_ad_seen_' + encodeURIComponent(a.text).slice(0, 300);
      try { at = Number(localStorage.getItem(key)); if (!at) { at = Date.now(); localStorage.setItem(key, String(at)); } }
      catch (e) { at = Date.now(); }
    }
    return Date.now() >= at && Date.now() < at + minutes * 60000;
  }

  /* Ads to show now: this TV's own first, then the shared ones, without repeats. */
  function current() {
    return loadRemote().then(function (r) {
      var seen = {}, out = [];
      local().concat(r).forEach(function (a) { if (live(a) && timed(a) && !seen[a.text]) { seen[a.text] = 1; out.push(a.text); } });
      return out;
    });
  }

  /* The text to paste into ads.json on GitHub so every TV gets these ads. */
  function exportJson() {
    return JSON.stringify({ ads: local().map(function (a) { var o = { text: a.text }; if (!a.on) o.on = false; if (a.from) o.from = a.from; if (a.to) o.to = a.to; if (a.startAt) o.startAt = a.startAt; if (a.duration) o.duration = a.duration; return o; }) }, null, 2);
  }

  function editUrl() {
    var m = /^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/.exec(cfg().url);
    return m ? 'https://github.com/' + m[1] + '/' + m[2] + '/edit/' + m[3] + '/' + m[4] : '';
  }

  /* Gives the phone page the current ads text, so the owner can copy it into GitHub from the phone. */
  function shareWithPhone() {
    if (!Net.proxy) return Promise.resolve(false);
    return fetch(Net.proxy + '/ads-share', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ads: local(), mode: cfg().mode, json: exportJson(), edit: editUrl() }) })
      .then(function (r) { return r.ok; }).catch(function () { return false; });
  }

  /* Changes made on the phone page arrive here. */
  function fromPhone(ev) {
    var list = (ev.ads || []).slice(0, 30).map(function (a) { return { text: clean(a.text), on: a.on !== false, from: String(a.from || '').slice(0, 10), to: String(a.to || '').slice(0, 10) }; }).filter(function (a) { return a.text; });
    saveLocal(list);
    var c = cfg(); c.mode = ev.mode === 'ads' ? 'ads' : 'news'; saveCfg(c);
    shareWithPhone();
    App.refreshTicker();
    U.toast(c.mode === 'ads' ? 'الشريط بقى إعلانات (من الموبايل)' : 'الشريط بقى أخبار (من الموبايل)');
  }

  function speedFactor() { return { slow: 20, normal: 14, fast: 9 }[cfg().speed] || 14; }

  return { cfg: cfg, saveCfg: saveCfg, local: local, saveLocal: saveLocal, clean: clean, parse: parse, live: live, current: current, exportJson: exportJson, editUrl: editUrl,
    shareWithPhone: shareWithPhone, fromPhone: fromPhone, speedFactor: speedFactor, REMOTE_DEFAULT: REMOTE_DEFAULT, refresh: function () { remote = null; try { localStorage.removeItem(CACHE); } catch (e) { /* ignore */ } } };
})();

/* Settings → ads admin (its own PIN). */
var AdsAdmin = (function () {
  var unlocked = false;

  function open(onDone) {
    var pin = Store.get('adsPin');
    if (unlocked) return panel(onDone);
    if (!pin) {
      var f1 = App.field('اختار رمز للوحة الإعلانات (4 أرقام أو أكتر)', '', 'password');
      App.modal({ title: 'لوحة الإعلانات', html: '<p class="muted">الرمز ده بيحمي الإعلانات من أي حد يغيّرها على التليفزيون.</p>', body: [f1.el], focus: f1.el, actions: [
        { label: 'حفظ', primary: true, fn: function () { var v = f1.input.value.trim(); if (!/^\d{4,8}$/.test(v)) return U.toast('الرمز لازم يكون من 4 لـ 8 أرقام'); Store.set('adsPin', v); unlocked = true; App.closeModal(); panel(onDone); } },
        { label: 'إلغاء', fn: App.closeModal }] });
      return;
    }
    var f = App.field('رمز لوحة الإعلانات', '', 'password');
    App.modal({ title: 'لوحة الإعلانات', body: [f.el], focus: f.el, actions: [
      { label: 'فتح', primary: true, fn: function () { if (f.input.value.trim() !== pin) return U.toast('الرمز غلط'); unlocked = true; App.closeModal(); panel(onDone); } },
      { label: 'إلغاء', fn: App.closeModal }] });
  }

  function panel(onDone) {
    var list = Ads.local();
    var rows = list.map(function (a, i) {
      return { label: (a.on ? '' : '⏸ ') + a.text.slice(0, 46) + (a.text.length > 46 ? '…' : ''), fn: function () { App.closeModal(); edit(i, onDone); } };
    });
    rows.push({ label: '+ إعلان جديد', primary: true, fn: function () { App.closeModal(); edit(-1, onDone); } });
    rows.push({ label: 'انشره لكل الأجهزة', fn: function () { App.closeModal(); publish(onDone); } });
    rows.push({ label: 'تم', fn: function () { App.closeModal(); if (onDone) onDone(); } });
    App.modal({ title: 'إعلاناتك (' + list.length + ')', html: '<p class="muted">الإعلانات دي بتظهر على التليفزيون ده على طول. عشان توصل لكل اللي مشغّلين التطبيق اضغط «انشره لكل الأجهزة».</p>', actions: rows });
    U.$('#modal-box').classList.add('ads-admin');
  }

  function edit(i, onDone) {
    var list = Ads.local();
    var a = i >= 0 ? list[i] : { text: '', on: true, from: '', to: '' };
    var t = App.field('نص الإعلان (كلام بس، من غير روابط)', a.text, 'text');
    t.input.style.direction = 'rtl';
    var from = App.field('يبدأ من (اختياري، مثلاً 2026-12-25)', a.from || '', 'text', 'YYYY-MM-DD');
    var to = App.field('ينتهي في (اختياري)', a.to || '', 'text', 'YYYY-MM-DD');
    var start = App.field('وقت البداية اختياري ISO مع المنطقة الزمنية', a.startAt || '', 'text', '2026-12-25T18:00:00+02:00');
    var duration = App.field('مدة العرض بالدقائق', String(a.duration || 1), 'text', '1');
    var okDate = function (s) { return !s || /^\d{4}-\d{2}-\d{2}$/.test(s); };
    var acts = [{ label: 'حفظ', primary: true, fn: function () {
      var txt = Ads.clean(t.input.value);
      if (!txt) return U.toast('اكتب نص الإعلان');
      var f = from.input.value.trim(), e = to.input.value.trim();
      if (!okDate(f) || !okDate(e)) return U.toast('اكتب التاريخ كده: 2026-12-25');
      var mins = Number(duration.input.value);
      if (!Number.isFinite(mins) || mins < 1 || mins > 1440) return U.toast('المدة من دقيقة لحد 1440 دقيقة');
      if (start.input.value && !isFinite(Date.parse(start.input.value))) return U.toast('راجع وقت البداية');
      var item = { text: txt, on: a.on !== false, from: f, to: e, startAt: start.input.value.trim() || new Date().toISOString(), duration: mins };
      if (i >= 0) list[i] = item; else list.push(item);
      Ads.saveLocal(list); Ads.shareWithPhone(); App.closeModal(); App.refreshTicker(); panel(onDone);
    } }];
    if (i >= 0) {
      acts.push({ label: a.on ? 'إيقاف مؤقت' : 'تشغيل', fn: function () { list[i].on = !a.on; Ads.saveLocal(list); Ads.shareWithPhone(); App.closeModal(); App.refreshTicker(); panel(onDone); } });
      if (i > 0) acts.push({ label: 'لفوق', fn: function () { var x = list.splice(i, 1)[0]; list.splice(i - 1, 0, x); Ads.saveLocal(list); Ads.shareWithPhone(); App.closeModal(); App.refreshTicker(); panel(onDone); } });
      acts.push({ label: 'حذف', fn: function () { list.splice(i, 1); Ads.saveLocal(list); Ads.shareWithPhone(); App.closeModal(); App.refreshTicker(); panel(onDone); } });
    }
    acts.push({ label: 'رجوع', fn: function () { App.closeModal(); panel(onDone); } });
    App.modal({ title: i >= 0 ? 'تعديل إعلان' : 'إعلان جديد', body: [t.el, from.el, to.el, start.el, duration.el], focus: t.el, actions: acts });
  }

  function publish(onDone) {
    Ads.shareWithPhone().then(function (ok) {
      var pre = '<pre class="ads-json">' + U.esc(Ads.exportJson()) + '</pre>';
      var steps = '<ol class="ads-steps"><li>من الإعدادات ← ريموت الموبايل، افتح صفحة الموبايل.</li><li>اضغط «إعلانات الشريط اللي تحت» وبعدها «انسخ النص».</li><li>اضغط «افتح ملف الإعلانات على GitHub»، امسح القديم والزق الجديد، واضغط Commit changes.</li></ol>' +
        '<p class="muted">كل تليفزيون مشغّل التطبيق هيجيب الإعلانات الجديدة خلال نص ساعة تقريباً.</p>';
      App.modal({ title: 'النشر لكل الأجهزة', html: (ok ? steps : '<p class="muted">خدمة التطبيق مش شغالة دلوقتي. ده النص اللي يتحط في ملف ads.json على GitHub:</p>') + pre,
        actions: [{ label: 'تمام', primary: true, fn: function () { App.closeModal(); panel(onDone); } }] });
    });
  }

  return { open: open };
})();
