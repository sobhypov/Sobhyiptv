/*
 * Playback check: runs on the TV and shows, in plain words, what works there and what does not:
 * the app's service, Samsung's player, test streams from the open web, and the user's own
 * subscription (TS and HLS, one at a time). Addresses are shown by host only, never with the
 * user name or password. The result is also kept on the service so the phone page can show it.
 */
var Diag = (function () {
  var TESTS = {
    hls: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    mp4: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
    mp3: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3'
  };

  function host(u) { var m = /^https?:\/\/([^\/:?#]+)/i.exec(u || ''); return m ? m[1] : '?'; }
  function ext(u) { var m = /\.([a-z0-9]{2,4})(\?|$)/i.exec(String(u || '').split('?')[0]); return m ? m[1] : ''; }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* Plays one address in a hidden media element for up to `ms` and reports what happened. */
  function tryMedia(url, kind, ms) {
    return new Promise(function (resolve) {
      var m = document.createElement(kind === 'audio' ? 'audio' : 'video');
      m.setAttribute('playsinline', '');
      m.muted = kind !== 'audio';
      m.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.01;pointer-events:none';
      document.body.appendChild(m);
      var t0 = Date.now(), done = false, startT = 0;
      function end(ok, why) {
        if (done) return;
        done = true;
        clearInterval(iv); clearTimeout(dog);
        var ab = m.webkitAudioDecodedByteCount;
        if (ok && kind !== 'audio' && typeof ab === 'number') why += ab > 0 ? ' · فيه صوت' : ' · مفيش صوت بيتفك';
        if (!ok && kind !== 'audio' && /COULD_NOT_RENDER|Format error/i.test(why)) why += ' · الفحص بيجرّب في شاشة صغيرة مخفية، وده بيفشل على تليفزيونات سامسونج. لو القنوات شغالة عندك فمفيش مشكلة';
        var info = { ok: ok, why: why, ms: Date.now() - t0, net: m.networkState, ready: m.readyState };
        try { m.pause(); m.removeAttribute('src'); m.load(); } catch (e) { /* ignore */ }
        setTimeout(function () { if (m.parentNode) m.parentNode.removeChild(m); }, 300);
        resolve(info);
      }
      m.addEventListener('error', function () { var e = m.error; end(false, 'خطأ ' + (e ? e.code : '?') + (e && e.message ? ' ' + e.message.slice(0, 60) : '')); });
      var iv = setInterval(function () {
        if (m.currentTime > startT + 0.4) end(true, 'شغال');
        else if (!startT && m.currentTime > 0) startT = m.currentTime;
      }, 300);
      var dog = setTimeout(function () { end(false, 'مفيش صورة/صوت خلال ' + Math.round(ms / 1000) + ' ثانية (net ' + m.networkState + ', ready ' + m.readyState + ')'); }, ms);
      try {
        m.src = url;
        var p = m.play();
        if (p && p.catch) p.catch(function (e) { if (e && e.name !== 'AbortError') end(false, e.name); });
      } catch (e) { end(false, String(e && e.message || e)); }
    });
  }

  /* Asks the server for the first bytes of a stream through the service, to see its answer code. */
  function probe(url) {
    if (!Net.proxy) return Promise.resolve('الخدمة مش شغالة');
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, 8000);
    return fetch(Net.proxy + '/probe?url=' + encodeURIComponent(url), { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { return r.json(); })
      .then(function (j) { clearTimeout(t); return 'رد السيرفر ' + j.status + (j.type ? ' · ' + j.type : '') + (j.redirect ? ' · بيحوّل لـ ' + j.redirect : ''); },
        function (e) { clearTimeout(t); return 'مفيش رد (' + (e && e.name || 'خطأ') + ')'; });
  }

  function fetchCheck(name, url, viaProxy) {
    var u = viaProxy ? (Net.proxy ? Net.url(url) : null) : url;
    if (!u) return Promise.resolve({ name: name, ok: false, why: 'الخدمة مش شغالة' });
    var t0 = Date.now();
    return fetch(u, { cache: 'no-store' }).then(function (r) {
      return { name: name, ok: r.ok, why: 'HTTP ' + r.status + ' · ' + (Date.now() - t0) + 'ms' };
    }, function (e) { return { name: name, ok: false, why: (e && e.name) || 'فشل' }; });
  }

  function model() {
    try { return webapis.productinfo.getRealModel() + ' · ' + webapis.productinfo.getFirmware(); } catch (e) { /* ignore */ }
    return navigator.userAgent.replace(/^.*\((.*?)\).*$/, '$1').slice(0, 60);
  }

  /* Runs every check in turn; onStep(list) is called as results arrive. */
  function run(onStep) {
    var out = [];
    function add(r) { out.push(r); onStep(out); return r; }
    function sec(t) { add({ section: t }); }

    sec('التطبيق والتليفزيون');
    add({ name: 'الجهاز', ok: true, why: model() });
    var svc = window.__SOBHY_STORE || Net.proxy ? Promise.resolve() : (Net.kickService(), new Promise(function (r) { setTimeout(r, 8000); }));
    return svc.then(function () {
    if (!window.__SOBHY_STORE) add({ name: 'خدمة التطبيق', ok: !!Net.proxy, why: Net.proxy ? 'شغالة (نسخة ' + (Net.status.version || '?') + ')' : 'مش شغالة (' + Net.status.tries + ' محاولة)' });
    if (!window.__SOBHY_STORE) add({ name: 'TizenBrew والخدمة', ok: Net.tb.status === 'started' || !!Net.proxy, why: (Net.tb.status || 'ماسألتش') + (Net.tb.error ? ' · ' + Net.tb.error : '') + ' · طلبات التشغيل ' + Net.tb.asked });
    add({ name: 'مشغّل سامسونج AVPlay', ok: Player.hasAVPlay(), why: Player.hasAVPlay() ? 'متاح' : 'مش متاح في الصفحة دي' });
    var v = document.createElement('video');
    add({ name: 'HLS في مشغّل التليفزيون', ok: !!(v.canPlayType('application/vnd.apple.mpegurl') || v.canPlayType('application/x-mpegURL')), why: v.canPlayType('application/vnd.apple.mpegurl') || v.canPlayType('application/x-mpegURL') || 'لأ' });
    add({ name: 'MPEG-TS في مشغّل التليفزيون', ok: !!v.canPlayType('video/mp2t'), why: v.canPlayType('video/mp2t') || 'مش معروف' });
    add({ name: 'MSE (للمشغّلات الإضافية)', ok: !!window.MediaSource, why: window.MediaSource ? 'متاح' : 'مش متاح' });

    }).then(function () {
      if (!Net.proxy) return;
      return Net.local('/logos-status', 4000).then(function (st) {
        var have = typeof Logos !== 'undefined' ? Logos.count() : 0;
        add({ name: 'لوجوهات القنوات', ok: !!st.loaded && have > 0,
          why: (st.loaded ? 'القائمة اتقرت (' + st.count + ' لوجو)' : st.loading ? 'الخدمة لسه بتقرا قائمة اللوجوهات' : 'القائمة ماتقرتش' + (st.error ? ': ' + st.error : '')) + ' · لقيت ' + have + ' لوجو لقنواتك' + (Logos.stats.error ? ' · ' + Logos.stats.error : '') });
      }, function () { add({ name: 'لوجوهات القنوات', ok: false, why: 'الخدمة دي قديمة ومفيهاش اللوجوهات (نسخة ' + (Net.status.version || '?') + ')' }); });
    }).then(function () {
      sec('النت');
      return Promise.all([
        fetchCheck('ESPN (الماتشات)', 'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard'),
        fetchCheck('365Scores (الدوري المصري) مباشر', 'https://webws.365scores.com/web/standings/?appTypeId=5&langId=27&competitions=552'),
        window.__SOBHY_STORE ? null : fetchCheck('365Scores عن طريق الخدمة', 'https://webws.365scores.com/web/standings/?appTypeId=5&langId=27&competitions=552', true)
      ]).then(function (rs) { rs.filter(Boolean).forEach(add); });
    }).then(function () {
      sec('بث تجريبي من النت (مش من اشتراكك)');
      return tryMedia(TESTS.hls, 'video', 12000).then(function (r) { add({ name: 'فيديو HLS تجريبي', ok: r.ok, why: r.why }); })
        .then(function () { return tryMedia(TESTS.mp4, 'video', 12000); }).then(function (r) { add({ name: 'فيديو MP4 تجريبي', ok: r.ok, why: r.why }); })
        .then(function () { return tryMedia(TESTS.mp3, 'audio', 10000); }).then(function (r) { add({ name: 'صوت MP3 تجريبي', ok: r.ok, why: r.why }); });
    }).then(function () {
      if (!IPTV.hasSub() || !IPTV.isXtream()) return;
      sec('اشتراكك');
      return IPTV.loadLive().then(function (live) {
        var ch = (live.channels || []).filter(function (c) { return c.streamId; })[0];
        if (!ch) { add({ name: 'قناة للتجربة', ok: false, why: 'مش لاقي قنوات' }); return; }
        var base = IPTV.liveUrl(ch.streamId).replace(/\.(ts|m3u8)$/i, '');
        add({ name: 'القناة اللي بجرّبها', ok: true, why: ch.name + ' · ' + host(base) });
        return (window.__SOBHY_STORE ? Promise.resolve() : probe(base + '.ts')).then(function (s) { if (s) add({ name: 'السيرفر (TS)', ok: /\s2\d\d/.test(s), why: s }); })
          .then(function () { return wait(1500); })
          .then(function () { return tryMedia(base + '.ts', 'video', 15000); }).then(function (r) { add({ name: 'تشغيل TS في مشغّل التليفزيون', ok: r.ok, why: r.why }); })
          .then(function () { return wait(2000); })
          .then(function () { return tryMedia(base + '.m3u8', 'video', 15000); }).then(function (r) { add({ name: 'تشغيل HLS في مشغّل التليفزيون', ok: r.ok, why: r.why }); });
      }, function (e) { add({ name: 'قايمة القنوات', ok: false, why: e.message }); });
    }).then(function () {
      var last = null;
      try { last = JSON.parse(localStorage.getItem('sobhy_lastplay') || 'null'); } catch (e) { /* ignore */ }
      if (last && last.log && last.log.length) {
        sec('آخر محاولة تشغيل فشلت (' + (last.name || '') + ')');
        last.log.forEach(function (x) { add({ name: x.name, ok: false, why: x.why }); });
      }
      share(out);
      return out;
    });
  }

  /* Sound test the viewer answers. Each way of playing sound is tried in turn, and the first one
     that comes out loud from the TV's speakers (or the JBL / sound bar) is saved for all playback. */
  function ask(q) {
    return new Promise(function (resolve) {
      App.modal({ title: q, html: '<div class="hint">قارن بصوت أي قناة عادية على التليفزيون، وجرّب تعلّي من الريموت.</div>', actions: [
        { label: 'أيوه، عالي وبيعلى', primary: true, fn: function () { App.closeModal(); resolve(true); } },
        { label: 'واطي أو مش سامع', fn: function () { App.closeModal(); resolve(false); } }] });
    });
  }
  function tone() {
    return new Promise(function (resolve) {
      var ctx = AudioRoute.ac();
      if (!ctx) return resolve('مفيش Web Audio');
      try {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = 520; g.gain.value = 0.7;
        o.connect(g); g.connect(ctx.destination); o.start();
        setTimeout(function () { o.stop(); resolve('حالة الصوت: ' + ctx.state); }, 2500);
      } catch (e) { resolve('خطأ ' + (e && e.message)); }
    });
  }
  function holder(kind) {
    var m = document.createElement(kind);
    m.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.01';
    document.body.appendChild(m);
    return m;
  }
  function finish(m, ms, extra) {
    return new Promise(function (resolve) {
      var err = '';
      var p = m.play();
      if (p && p.catch) p.catch(function (e) { err = e && e.name || 'error'; });
      var peak = 0;
      var t = setInterval(function () { var l = AudioRoute.level(m); if (l > peak) peak = l; }, 200);
      setTimeout(function () {
        clearInterval(t);
        var info = 'وقت ' + (m.currentTime || 0).toFixed(1) + 'ث' + (typeof m.webkitAudioDecodedByteCount === 'number' ? ' · بايتات صوت ' + m.webkitAudioDecodedByteCount : '') +
          (m._route ? ' · مستوى ' + peak.toFixed(2) : '') + (err ? ' · ' + err : '') + (m.error ? ' · خطأ ' + m.error.code : '') + (extra ? ' · ' + extra() : '');
        try { m.pause(); m.removeAttribute('src'); m.load(); } catch (e) { /* ignore */ }
        if (m.parentNode) m.parentNode.removeChild(m);
        resolve(info);
      }, ms);
    });
  }
  function playNative(url) { var m = holder('audio'); m.src = url; return finish(m, 6000); }
  function playWebAudio(url) {
    var m = holder('audio');
    m.crossOrigin = 'anonymous';
    if (!AudioRoute.attach(m)) { m.parentNode.removeChild(m); return Promise.resolve('Web Audio مش متاح'); }
    m.src = Net.media(url);
    return finish(m, 6000);
  }
  function playMse(url) {
    if (!window.MediaSource || !MediaSource.isTypeSupported('audio/mpeg')) return Promise.resolve('MSE مش متاح');
    return fetch(Net.media(url), { headers: { Range: 'bytes=0-1500000' } }).then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
      var m = holder('audio');
      var ms = new MediaSource();
      m.src = URL.createObjectURL(ms);
      ms.addEventListener('sourceopen', function () {
        try { var sb = ms.addSourceBuffer('audio/mpeg'); sb.appendBuffer(buf); } catch (e) { /* ignore */ }
      });
      return finish(m, 6000);
    }, function (e) { return 'تحميل فشل ' + (e && e.message); });
  }
  function soundTest(list, draw) {
    function add(r) { list.push(r); draw(list); }
    var res = {};
    add({ section: 'اختبار الصوت (طالع عالي من السماعات ولا لأ)' });
    if (typeof Radio !== 'undefined') Radio.stop();
    if (typeof Trailer !== 'undefined') Trailer.silence();
    function step(key, name, run, q) {
      return function () {
        U.toast('بجرّب: ' + name + ' (6 ثواني)…');
        return run().then(function (info) {
          return ask(q).then(function (y) { res[key] = y; add({ name: name, ok: y, why: info }); });
        });
      };
    }
    var chain = Promise.resolve()
      .then(step('native', 'موسيقى بمشغّل التليفزيون العادي', function () { return playNative(TESTS.mp3); }, 'الموسيقى دي طالعة عالية من السماعات؟'))
      .then(step('tone', 'نغمة من Web Audio', tone, 'النغمة دي طالعة عالية من السماعات؟'));
    if (Net.proxy) {
      chain = chain
        .then(step('webaudio', 'موسيقى عن طريق Web Audio', function () { return playWebAudio(TESTS.mp3); }, 'الموسيقى المرة دي طالعة عالية من السماعات؟'))
        .then(step('mse', 'موسيقى بالمشغّل الإضافي (MSE)', function () { return playMse(TESTS.mp3); }, 'والمرة دي؟ طالعة عالية من السماعات؟'));
    }
    return chain.then(function () {
      var pick = res.native ? 'native' : res.mse ? 'mse' : res.webaudio ? 'webaudio' : res.tone && Net.proxy ? 'webaudio' : '';
      var names = { native: 'مشغّل التليفزيون العادي', mse: 'المشغّل الإضافي (MSE)', webaudio: 'Web Audio مع تعلية' };
      if (pick) {
        AudioRoute.setPath(pick);
        add({ name: 'طريقة الصوت اللي اتحفظت', ok: true, why: names[pick] + '. كل القنوات والأفلام والراديو هيشتغلوا بيها.' });
      } else {
        add({ name: 'طريقة الصوت', ok: false, why: 'لو عندك سماعة أو ساوند بار على HDMI: إعدادات التليفزيون ← الصوت ← إعدادات الخبراء ← صيغة صوت الخرج الرقمي ← PCM. ده بيحل المشكلة غالبًا.' });
      }
      share(list);
    });
  }

  function share(list) {
    if (!Net.proxy) return;
    try {
      fetch(Net.proxy + '/diag-share', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ at: Date.now(), app: '2.9.2', items: list }) }).catch(function () {});
    } catch (e) { /* ignore */ }
  }

  return { run: run, host: host, ext: ext, soundTest: soundTest, share: share };
})();

Screens.diag = {
  title: 'فحص التشغيل', nav: 'فحص', icon: 'search', hidden: true,
  mount: function (root) {
    root.innerHTML = '';
    var wrap = h('<div class="diag"><div class="dg-head"><div class="dg-t">فحص التشغيل</div><div class="dg-s">بيجرّب الخدمة والمشغّل وبث تجريبي واشتراكك. بياخد حوالي دقيقة. صوّر الشاشة لما يخلص لو حاجة مش شغالة.</div></div><div class="dg-list"></div><div class="dg-acts"></div></div>');
    root.appendChild(wrap);
    var list = U.$('.dg-list', wrap), acts = U.$('.dg-acts', wrap);
    var btn = h('<div class="hbtn primary">' + ICONS.icon('search') + ' ابدأ الفحص</div>');
    acts.appendChild(btn);
    Nav.make(btn, function () { start(); });
    var sbtn = h('<div class="hbtn">' + ICONS.icon('radio') + ' اختبار الصوت</div>');
    acts.appendChild(sbtn);
    var last = [];
    var sounding = false;
    Nav.make(sbtn, function () {
      if (sounding) return;
      sounding = true;
      Diag.soundTest(last, draw).then(function () { sounding = false; }, function () { sounding = false; });
    });
    Nav.scroller(wrap, list);
    function draw(items) {
      list.innerHTML = items.map(function (r) {
        if (r.section) return '<div class="dg-sec">' + U.esc(r.section) + '</div>';
        return '<div class="dg-row ' + (r.ok ? 'ok' : 'bad') + '"><span class="dg-i">' + (r.ok ? '✓' : '✗') + '</span><span class="dg-n">' + U.esc(r.name) + '</span><span class="dg-w">' + U.esc(r.why || '') + '</span></div>';
      }).join('');
    }
    var running = false;
    function start() {
      if (running) return;
      running = true;
      btn.innerHTML = ICONS.icon('search') + ' بيفحص…';
      if (typeof Radio !== 'undefined') Radio.stop();
      Diag.run(function (items) { last = items; draw(items); }).then(function () {
        running = false;
        btn.innerHTML = ICONS.icon('search') + ' افحص تاني';
        list.appendChild(h('<div class="dg-done">خلص الفحص. دلوقتي اضغط «اختبار الصوت» وقولّي سمعت ولا لأ.</div>'));
        Nav.focus(sbtn);
      }, function (e) { running = false; btn.innerHTML = 'افحص تاني'; U.toast('الفحص وقف: ' + (e && e.message)); });
    }
    setTimeout(function () { Nav.focus(btn); }, 50);
    start();
  }
};
