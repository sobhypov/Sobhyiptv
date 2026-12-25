/*
 * Full-screen player.
 * Engines: Samsung AVPlay when the TV provides it, else HTML5 video (native HLS, then hls.js, then mpegts.js).
 * Features: resume, seek (faster when pressed again), pause, audio and subtitle tracks, picture size, speed,
 * sleep timer, previous channel, channel numbers, favorites, catch-up (Xtream archive).
 */
var Player = (function () {
  var el, video, overlay, spinner, errBox, numBox, barEl, panelEl, promptEl, subEl, sleepEl;
  var state = {
    open: false, item: null, list: null, index: 0, kind: 'live',
    engine: null, chain: [], attempt: 0, hls: null, mpegts: null,
    overlayTimer: null, watchdog: null, numBuf: '', numTimer: null, clockTimer: null, progTimer: null, saveTimer: null,
    playing: false, epgToken: 0, onClose: null, resumeAt: 0, prev: null, token: 0, startedAt: 0, failing: false, log: [],
    sleepAt: 0, seekStep: 10, lastSeek: 0, subTimer: null, speed: 1,
    bar: null, panel: null, prompt: null
  };
  var libs = {};
  var ASPECTS = [
    { id: 'fit', name: 'أصلي', css: 'contain', av: 'PLAYER_DISPLAY_MODE_LETTER_BOX' },
    { id: 'zoom', name: 'زوم (ملء الشاشة)', css: 'cover', av: 'PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO' },
    { id: 'stretch', name: 'مط', css: 'fill', av: 'PLAYER_DISPLAY_MODE_FULL_SCREEN' }
  ];

  function avplay() {
    try { return (window.webapis && window.webapis.avplay) ? window.webapis.avplay : null; } catch (e) { return null; }
  }

  function hasAVPlay() {
    if (Store.get('player').engine === 'html5') return false;
    return !!avplay();
  }

  function loadScript(src) {
    if (libs[src]) return libs[src];
    libs[src] = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = function () { libs[src] = null; reject(new Error('load ' + src)); };
      document.body.appendChild(s);
    });
    return libs[src];
  }

  function init() {
    el = U.$('#player'); video = U.$('#vid'); overlay = U.$('#pl-overlay'); spinner = U.$('#pl-spinner');
    errBox = U.$('#pl-error'); numBox = U.$('#pl-number'); barEl = U.$('#pl-actions'); panelEl = U.$('#pl-panel');
    promptEl = U.$('#pl-prompt'); subEl = U.$('#pl-subtext'); sleepEl = U.$('#pl-sleep');
    bindVideo(video);
  }

  function bindVideo(v) {
    video = v;
    video.addEventListener('playing', function () { if (state.engine && state.engine !== 'avplay') onPlaying(); });
    video.addEventListener('waiting', function () { busy(true); });
    // Only a real error of the attempt that is running counts: some TVs fire an error late for the
    // source that was just removed, which used to skip every remaining way of playing at once.
    video.addEventListener('error', function () {
      var step = state.chain[state.attempt];
      if (state.engine !== 'native' || !step || video.getAttribute('src') !== (state.nativeSrc || step.url)) return;
      var e = video.error;
      fail('native error ' + (e ? e.code : '?') + (e && e.message ? ' ' + e.message : ''));
    });
    video.addEventListener('ended', function () { if (state.kind !== 'live') ended(); });
  }

  function busy(on) { spinner.classList.toggle('hidden', !on); }

  /* Some TVs start a page's media muted, or at volume 0, when the page was opened from another app.
     Turn the sound on, and check a few seconds later whether any sound is being decoded. */
  function ensureSound() {
    if (state.engine === 'avplay') return;
    try { if (video.muted) video.muted = false; if (video.volume < 1) video.volume = 1; } catch (e) { /* ignore */ }
    clearTimeout(state.soundTimer);
    state.soundTimer = setTimeout(function () {
      if (!state.open || !state.playing || state.engine === 'avplay') return;
      var bytes = video.webkitAudioDecodedByteCount;
      state.audio = { muted: video.muted, volume: video.volume, bytes: typeof bytes === 'number' ? bytes : null };
      if (video.muted) U.toast('الصوت مكتوم من التليفزيون. اضغط OK أو أي زرار عشان يرجع.');
      else if (state.audio.bytes === 0) U.toast('الصورة شغالة بس مفيش صوت بيوصل من القناة دي. جرّب «المسار الصوتي» من قايمة المشغّل أو قناة تانية.');
    }, 5000);
  }

  function onPlaying() {
    var first = !state.playing;
    state.playing = true;
    ensureSound();
    clearTimeout(state.watchdog);
    busy(false);
    errBox.classList.add('hidden');
    if (first && state.resumeAt > 0) {
      var t = state.resumeAt;
      state.resumeAt = 0;
      setTimeout(function () { seekTo(t); }, 300);
    }
    if (first) applyAspect();
  }

  function isVodLike() { return state.kind !== 'live'; }

  function showOverlay(ms) {
    overlay.classList.remove('off');
    clearTimeout(state.overlayTimer);
    if (state.bar || state.panel) return;
    if (isVodLike() && isPaused()) return; // paused: the controls stay
    state.overlayTimer = setTimeout(function () { overlay.classList.add('off'); }, ms || 5000);
  }

  function hints() {
    var h = state.kind === 'live'
      ? 'OK القائمة · فوق/تحت أو CH +/- تغيير القناة · الأرقام لرقم القناة · <span class="key y">أصفر</span> مفضلة · رجوع للخروج'
      : 'OK إيقاف وتشغيل · يمين/شمال تقديم وترجيع (اضغط تاني يسرّع) · تحت القائمة · رجوع للخروج';
    U.$('#pl-hints').innerHTML = h;
  }

  function fillInfo() {
    var it = state.item;
    U.$('#pl-title').textContent = it.name || '';
    var sub = [];
    if (state.kind === 'live' && it.num) sub.push('قناة ' + it.num);
    if (state.kind === 'catchup') sub.push('إعادة · ' + U.time(it.catchup.start));
    if (it.group) sub.push(it.group);
    if (Store.isFav(it.key)) sub.push('★ في المفضلة');
    U.$('#pl-sub').textContent = sub.join(' · ');
    var logo = U.$('#pl-logo');
    var artwork = state.kind === 'live' ? Logos.get(it.name) || it.logo : it.logo;
    if (artwork) {
      logo.onerror = function () { if (state.kind !== 'live' || !Logos.fallback(logo,it.name)) logo.style.visibility = 'hidden'; };
      logo.style.visibility = 'visible';
      logo.src = state.kind==='live' ? Logos.src(artwork) : artwork;
    }
    else logo.style.visibility = 'hidden';
    U.$('#pl-epg').innerHTML = '';
    U.$('#pl-progress').classList.toggle('hidden', !isVodLike());
    U.$('#pl-transport').classList.toggle('hidden', !isVodLike());
    el.classList.toggle('vod', isVodLike());
    hints();
    if (state.kind === 'live' && it.streamId && IPTV.isXtream()) {
      var token = ++state.epgToken;
      IPTV.shortEpg(it.streamId).then(function (list) {
        if (token !== state.epgToken || !list.length) return;
        var now = list[0], next = list[1];
        var pct = Math.max(0, Math.min(100, (Date.now() - now.start) / (now.end - now.start) * 100));
        var html = '<span class="now">الآن:</span> ' + U.esc(now.title) + ' <span class="muted small">(' + U.time(now.start) + ' - ' + U.time(now.end) + ')</span>' +
          '<div class="epg-bar"><i style="width:' + pct.toFixed(0) + '%"></i></div>';
        if (next) html += '<span class="muted">بعده:</span> ' + U.esc(next.title) + ' <span class="muted small">' + U.time(next.start) + '</span>';
        U.$('#pl-epg').innerHTML = html;
      });
    }
  }

  function buildChain(url) {
    var path = url.split('?')[0].toLowerCase();
    var isHls = /\.m3u8$/.test(path) || /\/hls\//.test(path);
    var isTs = /\.ts$/.test(path);
    var chain = [];
    var pref = (Store.get('player') || {}).liveFormat;
    if (state.kind === 'live' && state.item && state.item.streamId && (isTs || isHls)) {
      // Xtream live: the TV's own player takes MPEG-TS and HLS straight from the server, so try
      // both formats there first; the script players come last.
      var ts = url.replace(/\.m3u8(\?|$)/i, '.ts$1'), hl = url.replace(/\.ts(\?|$)/i, '.m3u8$1');
      var first = pref === 'm3u8' ? hl : ts, second = pref === 'm3u8' ? ts : hl;
      if (AudioRoute.path() === 'mse' && window.MediaSource) {
        // On this TV the script players' sound reaches the speakers; the TV's own player's doesn't.
        chain.push({ engine: 'mpegts', url: ts }, { engine: 'hls', url: hl }, { engine: 'native', url: first }, { engine: 'native', url: second });
        return chain;
      }
      if (hasAVPlay()) chain.push({ engine: 'avplay', url: first });
      chain.push({ engine: 'native', url: first }, { engine: 'native', url: second });
      if (hasAVPlay()) chain.push({ engine: 'avplay', url: second });
      chain.push({ engine: 'hls', url: hl }, { engine: 'mpegts', url: ts });
      return chain;
    }
    if (hasAVPlay()) chain.push({ engine: 'avplay', url: url });
    if (isHls) {
      chain.push({ engine: 'native', url: url }, { engine: 'hls', url: url });
    } else if (isTs) {
      chain.push({ engine: 'mpegts', url: url }, { engine: 'native', url: url });
    } else {
      chain.push({ engine: 'native', url: url }, { engine: 'hls', url: url });
    }
    return chain;
  }

  function teardown() {
    ++state.token;
    state.stallAt = 0;
    clearTimeout(state.watchdog);
    state.nativeSrc = null;
    var av = avplay();
    if (state.engine === 'avplay' && av) {
      try { av.stop(); } catch (e) { /* ignore */ }
      try { av.close(); } catch (e) { /* ignore */ }
    }
    var obj = U.$('#av');
    if (obj) obj.parentNode.removeChild(obj);
    el.classList.remove('av', 'paused');
    document.documentElement.classList.remove('av-on');
    if (state.hls) { try { state.hls.destroy(); } catch (e) { /* ignore */ } state.hls = null; }
    if (state.mpegts) { try { state.mpegts.destroy(); } catch (e) { /* ignore */ } state.mpegts = null; }
    try { video.pause(); } catch (e) { /* ignore */ }
    video.removeAttribute('src');
    try { video.load(); } catch (e) { /* ignore */ }
    video.playbackRate = 1;
    video.classList.add('hidden');
    subEl.classList.add('hidden');
    state.engine = null;
    state.playing = false;
  }

  function shortName(step) {
    var ext = (/\.([a-z0-9]{2,4})(\?|$)/i.exec(step.url.split('?')[0]) || [])[1] || '';
    return ({ avplay: 'AVPlay', native: 'مشغّل التليفزيون', hls: 'HLS', mpegts: 'TS' }[step.engine] || step.engine) + (ext ? ' ' + ext : '');
  }

  function startAttempt() {
    teardown();
    var step = state.chain[state.attempt];
    var tok = state.token;
    if (!step) {
      if (state.panel) closePanel();
      if (state.bar) closeBar();
      busy(false);
      var tried = (state.log || []).map(function (x) { return U.esc(x.name + ': ' + x.why); }).join('<br>');
      errBox.innerHTML = 'مش قادر أشغّل ده دلوقتي.<br><span class="muted small">ممكن يكون السيرفر واقف أو الرابط اتغيّر. جرّب' +
        (state.kind === 'live' ? ' قناة تانية بـ فوق/تحت، أو' : '') + ' اضغط OK لإعادة المحاولة أو رجوع للخروج.</span>' +
        (tried ? '<div class="pl-tried">' + tried + '</div>' : '');
      errBox.classList.remove('hidden');
      try { localStorage.setItem('sobhy_lastplay', JSON.stringify({ at: Date.now(), name: state.item && state.item.name, kind: state.kind, log: state.log })); } catch (e) { /* ignore */ }
      return;
    }
    busy(true);
    errBox.classList.add('hidden');
    // Servers that allow one connection need a moment to drop the last attempt before the next one.
    var wait = state.attempt > 0 ? (state.kind === 'live' ? 1200 : 600) : 0;
    setTimeout(function () { if (tok === state.token && state.open) run(step, tok); }, wait);
  }

  function run(step, tok) {
    state.engine = step.engine;
    state.startedAt = Date.now();
    state.watchdog = setTimeout(function () { if (tok === state.token && !state.playing) fail('مفيش رد خلال ' + (step.engine === 'avplay' ? 25 : 15) + ' ثانية'); }, step.engine === 'avplay' ? 25000 : 15000);
    try {
      if (step.engine === 'avplay') playAV(step.url);
      else if (step.engine === 'native') playNative(step.url);
      else if (step.engine === 'hls') playHls(step.url);
      else playMpegts(step.url);
    } catch (e) { fail(e); }
  }

  function failNow(reason) { fail(reason); }
  function fail(reason) {
    if (!state.open || state.failing) return;
    var step = state.chain[state.attempt];
    var why = String(reason && reason.message || reason || '');
    console.log('[player] ' + state.engine + ' failed: ' + why);
    state.log = state.log || [];
    if (step) state.log.push({ name: shortName(step), why: why.slice(0, 80) });
    state.failing = true;
    state.attempt++;
    var failedToken = state.token;
    setTimeout(function () {
      state.failing = false;
      if (state.open && failedToken === state.token) startAttempt();
    }, 0);
  }

  function playAV(url) {
    var tk = state.token;
    var fail = function (r) { if (tk === state.token) failNow(r); };
    var av = avplay();
    el.classList.add('av');
    document.documentElement.classList.add('av-on');
    var obj = document.createElement('object');
    obj.type = 'application/avplayer';
    obj.id = 'av';
    el.insertBefore(obj, el.firstChild);
    av.open(url);
    av.setDisplayRect(0, 0, 1920, 1080);
    av.setListener({
      onbufferingstart: function () { busy(true); },
      onbufferingcomplete: function () { busy(false); },
      onstreamcompleted: function () { if (tk === state.token && state.open) { if (isVodLike()) ended(); else fail('انتهى البث'); } },
      oncurrentplaytime: function () { if (!state.playing) onPlaying(); },
      onerror: function (err) { fail('avplay ' + err); },
      onsubtitlechange: function (duration, text) { showSubtitle(text, duration); },
      onevent: function () { }
    });
    av.prepareAsync(function () {
      if (!state.open || tk !== state.token) return;
      try { av.play(); onPlaying(); } catch (e) { fail(e); }
    }, function (e) { fail('prepare ' + (e && e.name)); });
  }

  function playNative(url) {
    video.classList.remove('hidden');
    var path = url.split('?')[0].toLowerCase();
    if (/\.m3u8$/.test(path) && !video.canPlayType('application/vnd.apple.mpegurl') && !video.canPlayType('application/x-mpegURL')) return fail('no native hls');
    var r = AudioRoute.prepare(video, url, { playlist: /\.m3u8$/.test(path), bind: bindVideo });
    video = r.el;
    video.classList.remove('hidden');
    state.nativeSrc = r.url;
    video.src = r.url;
    var p = video.play();
    if (p && p.catch) p.catch(function (e) { if (e && e.name === 'NotSupportedError') fail('native ' + e.name); });
  }

  function playHls(url) {
    var tk = state.token;
    var fail = function (r) { if (tk === state.token) failNow(r); };
    loadScript('vendor/hls.min.js').then(function () {
      if (!state.open || tk !== state.token) return;
      if (!window.Hls || !window.Hls.isSupported()) return fail('hls.js unsupported');
      video.classList.remove('hidden');
      AudioRoute.prepare(video, url, { mse: true });
      var hls = new window.Hls({ enableWorker: true, maxBufferLength: 30, backBufferLength: 30 });
      state.hls = hls;
      hls.on(window.Hls.Events.ERROR, function (ev, data) { if (data && data.fatal) fail('hls ' + data.type + ' ' + data.details); });
      hls.loadSource(Net.proxy ? Net.url(url, true) : url);
      hls.attachMedia(video);
      hls.on(window.Hls.Events.MANIFEST_PARSED, function () { video.play(); });
    }, function (e) { fail(e); });
  }

  function playMpegts(url) {
    var tk = state.token;
    var fail = function (r) { if (tk === state.token) failNow(r); };
    loadScript('vendor/mpegts.js').then(function () {
      if (!state.open || tk !== state.token) return;
      var m = window.mpegts;
      if (!m || !m.getFeatureList().mseLivePlayback) return fail('mpegts unsupported');
      video.classList.remove('hidden');
      AudioRoute.prepare(video, url, { mse: true });
      var p = m.createPlayer({ type: 'mpegts', isLive: state.kind === 'live', url: Net.proxy ? Net.url(url) : url }, { enableWorker: true });
      state.mpegts = p;
      p.on(m.Events.ERROR, function (t, d) { fail('mpegts ' + t + ' ' + d); });
      p.attachMediaElement(video);
      p.load();
      var pr = p.play();
      if (pr && pr.catch) pr.catch(function () { });
    }, function (e) { fail(e); });
  }

  /* ---------- time, seeking, progress ---------- */
  function times() {
    var av = avplay();
    if (state.engine === 'avplay' && av) {
      try { return { cur: av.getCurrentTime() / 1000, total: av.getDuration() / 1000 }; } catch (e) { return { cur: 0, total: 0 }; }
    }
    return { cur: video.currentTime || 0, total: isFinite(video.duration) ? video.duration : 0 };
  }

  function seekTo(sec) {
    var av = avplay();
    if (state.engine === 'avplay' && av) { try { av.seekTo(Math.max(0, sec) * 1000); } catch (e) { /* ignore */ } }
    else if (isFinite(video.duration)) video.currentTime = Math.max(0, Math.min(video.duration - 1, sec));
    setTimeout(updateProgress, 300);
  }

  function seek(dir) {
    if (!isVodLike()) return;
    var now = Date.now();
    state.seekStep = now - state.lastSeek < 700 ? Math.min(state.seekStep * 2, 300) : 10;
    state.lastSeek = now;
    seekTo(times().cur + dir * state.seekStep);
    showOverlay(3000);
    hit(dir > 0 ? 'ff' : 'rw', state.seekStep);
    var si = U.$('#pl-seekinfo');
    if (si) si.textContent = (dir > 0 ? '+' : '−') + state.seekStep + ' ث';
  }

  function updateProgress() {
    if (state.open && state.kind === 'live' && state.playing && !state.failing && !document.hidden && !isPaused()) {
      var pos = times().cur;
      // AVPlay can report a constant zero on live channels with no time base.
      if (state.engine === 'avplay' && !pos && spinner.classList.contains('hidden')) state.stallAt = 0;
      else if (!state.stallAt || state.lastPos !== pos) {
        state.stallAt = Date.now();
        state.lastPos = pos;
      } else if (Date.now() - state.stallAt > 20000) {
        if (state.recoveries >= 2) {
          state.attempt = state.chain.length;
          startAttempt();
          return;
        }
        state.recoveries++;
        state.stallAt = 0;
        U.toast('البث وقف · بنعيد الاتصال ' + state.recoveries + '/2');
        if (state.recoveries === 1) startAttempt();
        else fail('البث متوقف');
      }
    } else state.stallAt = 0;
    if (!state.open || !isVodLike()) return;
    var t = times();
    U.$('#pl-bar').style.width = t.total ? Math.min(100, t.cur / t.total * 100) + '%' : '0';
    var si = U.$('#pl-seekinfo');
    var keep = si && Date.now() - state.lastSeek < 1500 ? si.textContent : '';
    U.$('#pl-times').innerHTML = '<span>' + U.dur(t.cur) + '</span><span id="pl-seekinfo">' + keep + '</span><span>' + (t.total ? '−' + U.dur(t.total - t.cur) : '') + '</span>';
  }

  function saveProgress() {
    if (state.kind !== 'vod' || !state.playing) return;
    var t = times();
    History.saveProgress(state.item, t.cur, t.total);
  }

  function tick() {
    U.$('#pl-clock').textContent = U.time(new Date());
    if (state.sleepAt) {
      var left = state.sleepAt - Date.now();
      if (left <= 0) { state.sleepAt = 0; close(); U.toast('وقفت التشغيل بمؤقت النوم. تصبح على خير'); return; }
      sleepEl.textContent = 'مؤقت النوم: ' + Math.ceil(left / 60000) + ' د';
      sleepEl.classList.remove('hidden');
    } else sleepEl.classList.add('hidden');
  }

  function showSubtitle(text, duration) {
    clearTimeout(state.subTimer);
    subEl.style.fontSize = (Store.get('subtitleSize') || 38) + 'px';
    subEl.innerHTML = U.esc(U.stripHtml(text || '')).replace(/\n/g, '<br>');
    subEl.classList.toggle('hidden', !text);
    if (duration) state.subTimer = setTimeout(function () { subEl.classList.add('hidden'); }, duration);
  }

  /* ---------- tracks, picture, speed ---------- */
  function langName(code) {
    var map = { ara: 'عربي', ar: 'عربي', eng: 'إنجليزي', en: 'إنجليزي', fre: 'فرنسي', fra: 'فرنسي', fr: 'فرنسي', tur: 'تركي', tr: 'تركي', spa: 'إسباني', es: 'إسباني', ger: 'ألماني', deu: 'ألماني', de: 'ألماني', und: 'غير محدد' };
    if (!code) return '';
    return map[String(code).toLowerCase()] || String(code);
  }

  function getTracks(kind) {
    var out = [];
    var av = avplay();
    var type = kind === 'audio' ? 'AUDIO' : 'TEXT';
    if (state.engine === 'avplay' && av) {
      try {
        var cur = -1;
        (av.getCurrentStreamInfo() || []).forEach(function (s) { if (s.type === type) cur = s.index; });
        (av.getTotalTrackInfo() || []).forEach(function (t) {
          if (t.type !== type) return;
          var ex = {}; try { ex = JSON.parse(t.extra_info || '{}'); } catch (e) { /* ignore */ }
          out.push({ id: t.index, name: langName(ex.language || ex.track_lang) || ((kind === 'audio' ? 'صوت ' : 'ترجمة ') + (out.length + 1)), on: t.index === cur });
        });
      } catch (e) { /* ignore */ }
      return out;
    }
    if (state.hls) {
      var list = kind === 'audio' ? state.hls.audioTracks : state.hls.subtitleTracks;
      var curH = kind === 'audio' ? state.hls.audioTrack : state.hls.subtitleTrack;
      (list || []).forEach(function (t, i) { out.push({ id: i, name: langName(t.lang) || t.name || ('مسار ' + (i + 1)), on: i === curH }); });
      return out;
    }
    if (kind === 'audio' && video.audioTracks) {
      for (var i = 0; i < video.audioTracks.length; i++) out.push({ id: i, name: langName(video.audioTracks[i].language) || video.audioTracks[i].label || ('صوت ' + (i + 1)), on: video.audioTracks[i].enabled });
    }
    if (kind === 'text' && video.textTracks) {
      for (var j = 0; j < video.textTracks.length; j++) out.push({ id: j, name: langName(video.textTracks[j].language) || video.textTracks[j].label || ('ترجمة ' + (j + 1)), on: video.textTracks[j].mode === 'showing' });
    }
    return out;
  }

  function setTrack(kind, id) {
    var av = avplay();
    if (state.engine === 'avplay' && av) {
      try {
        if (kind === 'text') {
          if (id < 0) { av.setSilentSubtitle(true); subEl.classList.add('hidden'); return; }
          av.setSilentSubtitle(false);
        }
        av.setSelectTrack(kind === 'audio' ? 'AUDIO' : 'TEXT', id);
      } catch (e) { U.toast('مش قادر أغيّر المسار ده'); }
      return;
    }
    if (state.hls) {
      if (kind === 'audio') state.hls.audioTrack = id;
      else { state.hls.subtitleDisplay = id >= 0; state.hls.subtitleTrack = id; }
      return;
    }
    if (kind === 'audio' && video.audioTracks) { for (var i = 0; i < video.audioTracks.length; i++) video.audioTracks[i].enabled = i === id; }
    if (kind === 'text' && video.textTracks) { for (var j = 0; j < video.textTracks.length; j++) video.textTracks[j].mode = j === id ? 'showing' : 'disabled'; }
  }

  function currentAspect() {
    var id = Store.get('player').aspect || 'fit';
    return ASPECTS.filter(function (a) { return a.id === id; })[0] || ASPECTS[0];
  }

  function applyAspect() {
    var a = currentAspect();
    video.style.objectFit = a.css;
    var av = avplay();
    if (state.engine === 'avplay' && av) { try { av.setDisplayMethod(a.av); } catch (e) { /* ignore */ } }
  }

  function speeds() { return state.engine === 'avplay' ? [1, 2] : [0.75, 1, 1.25, 1.5, 2]; }

  function setSpeed(s) {
    state.speed = s;
    var av = avplay();
    if (state.engine === 'avplay' && av) { try { av.setSpeed(s); } catch (e) { U.toast('السرعة دي مش مدعومة هنا'); } }
    else video.playbackRate = s;
  }

  /* ---------- action bar and option panels ---------- */
  function actionsFor() {
    var a = [];
    if (isVodLike()) {
      a.push({ ic: 'play', label: isPaused() ? 'تشغيل' : 'إيقاف مؤقت', fn: togglePause, keep: true });
      if (state.item.type === 'episode') a.push({ ic: 'forward', label: 'تخطي ٩٠ ث', fn: function () { seekTo(times().cur + 90); } });
      a.push({ ic: 'rewind', label: '−30 ث', fn: function () { seekTo(times().cur - 30); }, keep: true });
      a.push({ ic: 'forward', label: '+30 ث', fn: function () { seekTo(times().cur + 30); }, keep: true });
    } else {
      a.push({ ic: 'swap', label: 'القناة السابقة', fn: previousChannel });
      a.push({ ic: 'star', label: Store.isFav(state.item.key) ? 'شيل من المفضلة' : 'ضيف للمفضلة', fn: toggleFav, keep: true });
    }
    if (state.engine !== 'avplay' && document.pictureInPictureEnabled && video.requestPictureInPicture) {
      a.push({ ic: 'aspect', label: 'صورة داخل صورة', fn: function () {
        var request = document.pictureInPictureElement ? document.exitPictureInPicture() : video.requestPictureInPicture();
        request.catch(function () { U.toast('الجهاز منع العرض المصغر'); });
      } });
    }
    a.push({ ic: 'audio', label: 'الصوت', fn: function () { openPanel('الصوت', tracksOptions('audio')); } });
    a.push({ ic: 'cc', label: 'الترجمة', fn: function () { openPanel('الترجمة', tracksOptions('text')); } });
    a.push({ ic: 'aspect', label: 'مقاس الصورة', fn: function () {
      openPanel('مقاس الصورة', ASPECTS.map(function (x) { return { name: x.name, on: x.id === currentAspect().id, fn: function () { var p = Store.get('player'); p.aspect = x.id; Store.set('player', p); applyAspect(); } }; }));
    } });
    if (isVodLike()) a.push({ ic: 'speed', label: 'السرعة', fn: function () {
      openPanel('سرعة التشغيل', speeds().map(function (s) { return { name: s + 'x', on: s === state.speed, fn: function () { setSpeed(s); } }; }));
    } });
    a.push({ ic: 'moon', label: 'مؤقت النوم', fn: function () {
      openPanel('مؤقت النوم', [0, 15, 30, 60, 90, 120].map(function (m) {
        return { name: m ? m + ' دقيقة' : 'من غير مؤقت', on: !m && !state.sleepAt, fn: function () { state.sleepAt = m ? Date.now() + m * 60000 : 0; tick(); U.toast(m ? 'التشغيل هيقف بعد ' + m + ' دقيقة' : 'اتلغى مؤقت النوم'); } };
      }));
    } });
    return a;
  }

  function tracksOptions(kind) {
    var tr = getTracks(kind);
    var opts = tr.map(function (t) { return { name: t.name, on: t.on, fn: function () { setTrack(kind, t.id); } }; });
    if (kind === 'text') opts.unshift({ name: 'من غير ترجمة', on: !tr.some(function (t) { return t.on; }), fn: function () { setTrack('text', -1); } });
    if (!tr.length) opts.push({ name: kind === 'audio' ? 'مفيش مسارات صوت تانية في البث ده' : 'مفيش ترجمة في البث ده', disabled: true });
    return opts;
  }

  function openBar(index) {
    var acts = actionsFor();
    state.bar = { acts: acts, index: index || 0 };
    barEl.innerHTML = acts.map(function (a, i) { return '<div class="pa' + (i === state.bar.index ? ' on' : '') + '">' + ICONS.icon(a.ic) + '<span>' + U.esc(a.label) + '</span></div>'; }).join('');
    barEl.classList.remove('hidden');
    overlay.classList.add('with-bar');
    showOverlay();
  }

  function closeBar() {
    state.bar = null;
    barEl.classList.add('hidden');
    overlay.classList.remove('with-bar');
    showOverlay(3000);
  }

  function barMove(d) {
    var b = state.bar;
    b.index = Math.max(0, Math.min(b.acts.length - 1, b.index + d));
    U.$$('.pa', barEl).forEach(function (x, i) { x.classList.toggle('on', i === b.index); });
  }

  function barSelect() {
    var idx = state.bar.index;
    var a = state.bar.acts[idx];
    a.fn();
    if (a.keep && state.bar && state.open) openBar(idx);
  }

  function openPanel(title, options) {
    var sel = options.map(function (o) { return !!o.on; }).indexOf(true);
    state.panel = { options: options, index: Math.max(0, sel) };
    panelEl.innerHTML = '<h3>' + U.esc(title) + '</h3><div class="pp-list">' + options.map(function (o, i) {
      return '<div class="pp' + (o.on ? ' cur' : '') + (o.disabled ? ' dis' : '') + (i === state.panel.index ? ' on' : '') + '"><span>' + U.esc(o.name) + '</span>' + (o.on ? '<b>✓</b>' : '') + '</div>';
    }).join('') + '</div>';
    panelEl.classList.remove('hidden');
  }

  function closePanel() { state.panel = null; panelEl.classList.add('hidden'); }

  function panelMove(d) {
    var p = state.panel;
    p.index = Math.max(0, Math.min(p.options.length - 1, p.index + d));
    U.$$('.pp', panelEl).forEach(function (x, i) { x.classList.toggle('on', i === p.index); });
  }

  function panelSelect() {
    var o = state.panel.options[state.panel.index];
    if (o.disabled) return;
    o.fn();
    closePanel();
  }

  /* ---------- resume prompt ---------- */
  function askResume(p, go) {
    state.prompt = { index: 0, go: go };
    promptEl.innerHTML = '<div class="pr-title">تكمّل من مكان ما وقفت؟</div><div class="pr-sub">وقفت عند ' + U.dur(p.pos) + ' من ' + U.dur(p.dur) + '</div>' +
      '<div class="pr-bar"><i style="width:' + Math.round(p.pos / p.dur * 100) + '%"></i></div>' +
      '<div class="pr-btns"><div class="pr-b on">' + ICONS.icon('play') + ' كمّل من ' + U.dur(p.pos) + '</div><div class="pr-b">من الأول</div></div>';
    promptEl.classList.remove('hidden');
    busy(false);
  }

  /* End of an episode: offer the next one, which starts by itself after a few seconds. */
  function ended() {
    var it = state.item;
    if (!it || it.type !== 'episode' || !it.series) { close(); return; }
    saveProgress();
    var t = times();
    History.saveProgress(it, t.total || 1e9, t.total || 1e9);
    var next = { type: 'nextep', key: 'next:' + it.series.id, series: it.series, season: it.season, epIndex: (it.epIndex || 0) + 1, name: it.series.name };
    var left = 8;
    var cb = state.onClose;
    state.prompt = { index: 0, go: function (yes) {
      clearInterval(state.nextTimer);
      if (yes) { state.onClose = null; close(); History.resume(next, cb); } else close();
    } };
    var draw = function () {
      promptEl.innerHTML = '<div class="pr-title">الحلقة الجاية من ' + U.esc(it.series.name) + '</div><div class="pr-sub">بتبدأ بعد ' + left + ' ثواني</div>' +
        '<div class="pr-btns"><div class="pr-b' + (state.prompt.index === 0 ? ' on' : '') + '">' + ICONS.icon('play') + ' شغّلها دلوقتي</div><div class="pr-b' + (state.prompt.index === 1 ? ' on' : '') + '">خروج</div></div>';
    };
    draw();
    promptEl.classList.remove('hidden');
    clearInterval(state.nextTimer);
    state.nextTimer = setInterval(function () {
      if (!state.prompt) { clearInterval(state.nextTimer); return; }
      left--;
      if (left <= 0) { var pr = state.prompt; state.prompt = null; promptEl.classList.add('hidden'); pr.go(pr.index === 0); return; }
      draw();
    }, 1000);
  }

  function promptKey(k) {
    var pr = state.prompt;
    if (k === KEY.LEFT || k === KEY.RIGHT) {
      pr.index = 1 - pr.index;
      U.$$('.pr-b', promptEl).forEach(function (x, i) { x.classList.toggle('on', i === pr.index); });
    } else if (k === KEY.ENTER) {
      var resume = pr.index === 0;
      state.prompt = null;
      promptEl.classList.add('hidden');
      pr.go(resume);
    }
  }

  /* ---------- main API ---------- */
  function play(item, opts) {
    if (typeof Devotional !== 'undefined' && Devotional.current()) Devotional.stop();
    opts = opts || {};
    if (typeof Trailer !== 'undefined') Trailer.silence();
    if (typeof Radio !== 'undefined' && (Radio.playing() || Radio.loading())) Radio.stop();
    if (state.open && state.kind === 'live' && (opts.kind || 'live') === 'live' && state.item && state.item.key !== item.key) {
      state.prev = { item: state.item, list: state.list, index: state.index };
    }
    saveProgress();
    state.recoveries = 0;
    state.item = item;
    state.list = opts.list || null;
    state.index = opts.index || 0;
    state.kind = item.catchup ? 'catchup' : (opts.kind || 'live');
    state.onClose = opts.onClose || null;
    state.resumeAt = 0;
    state.speed = 1;
    if (state.bar) closeBar();
    if (state.panel) closePanel();
    if (!state.open) {
      state.open = true;
      el.classList.remove('hidden');
      document.documentElement.classList.add('playing');
      tick();
      state.clockTimer = setInterval(tick, 15000);
      state.progTimer = setInterval(updateProgress, 1000);
      state.saveTimer = setInterval(saveProgress, 10000);
    }
    var url = item.catchup ? IPTV.catchupUrl(item.streamId, item.catchup.start, item.catchup.minutes) : (item.playUrl || IPTV.urlFor(item));
    state.chain = buildChain(url);
    state.attempt = 0;
    state.log = [];
    if (state.kind === 'live') {
      Store.set('lastChannel', { key: item.key, name: item.name, logo: item.logo || '', url: item.url || '', src: item.src, streamId: item.streamId || null, num: item.num || null, group: item.group || '' });
      History.addChannel(item);
      if (typeof Follow !== 'undefined') Follow.notePlay(item);
      if (typeof Radio !== 'undefined') Radio.stop();
    }
    if (typeof Radio !== 'undefined') Radio.stop();
    fillInfo();
    var saved = state.kind === 'vod' ? History.getProgress(item.key) : null;
    if (saved && saved.pos > 60) {
      teardown();
      overlay.classList.remove('off');
      askResume(saved, function (resume) {
        state.resumeAt = resume ? saved.pos : 0;
        if (!resume) History.clearProgress(item.key);
        showOverlay(4000);
        startAttempt();
      });
      return;
    }
    showOverlay(5000);
    startAttempt();
  }

  function close() {
    if (!state.open) return;
    saveProgress();
    state.open = false;
    state.prompt = null;
    promptEl.classList.add('hidden');
    if (state.bar) closeBar();
    if (state.panel) closePanel();
    teardown();
    clearInterval(state.clockTimer); clearInterval(state.progTimer); clearInterval(state.saveTimer);
    el.classList.add('hidden');
    document.documentElement.classList.remove('playing');
    errBox.classList.add('hidden');
    numBox.classList.add('hidden');
    var cb = state.onClose;
    state.onClose = null;
    if (cb) cb(state.index);
  }

  function zap(d) {
    if (!state.list || state.kind !== 'live' || !state.list.length) return;
    var n = state.list.length;
    var i = (state.index + d + n) % n;
    play(state.list[i], { list: state.list, index: i, kind: 'live', onClose: state.onClose });
  }

  function previousChannel() {
    if (!state.prev) { U.toast('مفيش قناة سابقة لسه'); return; }
    var p = state.prev;
    play(p.item, { list: p.list, index: p.index, kind: 'live', onClose: state.onClose });
  }

  function isPaused() {
    var av = avplay();
    if (state.engine === 'avplay' && av) { try { return av.getState() === 'PAUSED'; } catch (e) { return false; } }
    return video.paused && state.playing;
  }

  // Flashes a transport button, as on an iPhone; the seek buttons show how far one press goes.
  function hit(a, secs) {
    var b = U.$('#pl-transport .pt-b[data-a="' + a + '"]');
    if (!b) return;
    if (secs) { var t = b.querySelector('b'); if (t) t.textContent = secs >= 60 ? Math.round(secs / 60) + 'د' : secs; }
    b.classList.add('hit');
    clearTimeout(b._t);
    b._t = setTimeout(function () { b.classList.remove('hit'); var t = b.querySelector('b'); if (t) t.textContent = '10'; }, 450);
  }

  function togglePause() {
    var av = avplay();
    if (state.engine === 'avplay' && av) {
      try { if (av.getState() === 'PLAYING') av.pause(); else av.play(); } catch (e) { /* ignore */ }
    } else if (video.paused) video.play(); else video.pause();
    el.classList.toggle('paused', isPaused());
    hit('pp');
    showOverlay(4000);
  }

  function toggleFav() {
    var added = Store.toggleFav(state.item);
    U.toast(added ? 'اتضافت للمفضلة ★' : 'اتشالت من المفضلة');
    fillInfo();
  }

  function digit(d) {
    if (!state.list || state.kind !== 'live') return;
    state.numBuf = (state.numBuf + d).slice(-4);
    numBox.textContent = state.numBuf;
    numBox.classList.remove('hidden');
    clearTimeout(state.numTimer);
    state.numTimer = setTimeout(function () {
      var target = Number(state.numBuf);
      state.numBuf = '';
      numBox.classList.add('hidden');
      var idx = -1;
      for (var i = 0; i < state.list.length; i++) { if (Number(state.list[i].num) === target) { idx = i; break; } }
      if (idx < 0 && target >= 1 && target <= state.list.length) idx = target - 1;
      if (idx >= 0) play(state.list[idx], { list: state.list, index: idx, kind: 'live', onClose: state.onClose });
      else U.toast('مفيش قناة رقم ' + target);
    }, 1500);
  }

  function handle(e) {
    if (state.open && e.keyCode === KEY.ENTER && !state.panel && !state.bar && !state.prompt &&
        state.chain.length && state.attempt >= state.chain.length && !errBox.classList.contains('hidden')) {
      state.attempt = state.recoveries = 0;
      state.log = [];
      startAttempt();
      return true;
    }
    // A key press counts as the viewer's go-ahead, which lets a muted player turn its sound on.
    if (state.engine && state.engine !== 'avplay' && video && video.muted) { try { video.muted = false; video.volume = 1; var p0 = video.play(); if (p0 && p0.catch) p0.catch(function () {}); } catch (x) { /* ignore */ } }
    if (!state.open) return false;
    var k = e.keyCode;
    var back = k === KEY.BACK || k === KEY.ESC || k === KEY.BACKSPACE;
    if (state.prompt) { if (back) close(); else promptKey(k); return true; }
    if (state.panel) {
      if (back || k === KEY.RIGHT) closePanel();
      else if (k === KEY.UP) panelMove(-1);
      else if (k === KEY.DOWN) panelMove(1);
      else if (k === KEY.ENTER) panelSelect();
      return true;
    }
    if (state.bar) {
      if (back || k === KEY.UP) closeBar();
      else if (k === KEY.LEFT) barMove(1);
      else if (k === KEY.RIGHT) barMove(-1);
      else if (k === KEY.ENTER) barSelect();
      else if (k === KEY.PLAYPAUSE || k === KEY.PLAY || k === KEY.PAUSE) togglePause();
      showOverlay();
      return true;
    }
    if (back || k === KEY.STOP) { close(); return true; }
    if (k >= 48 && k <= 57) { digit(String(k - 48)); return true; }
    switch (k) {
      case KEY.UP: case KEY.CHUP: case KEY.PGUP: if (state.kind === 'live') zap(1); else showOverlay(); return true;
      case KEY.DOWN: case KEY.CHDOWN: case KEY.PGDOWN: if (state.kind === 'live') zap(-1); else openBar(); return true;
      case KEY.RIGHT: seek(1); return true;
      case KEY.LEFT: seek(-1); return true;
      case KEY.FF: seekTo(times().cur + 60); showOverlay(3000); hit('ff', 60); return true;
      case KEY.RW: seekTo(times().cur - 60); showOverlay(3000); hit('rw', 60); return true;
      case KEY.PLAYPAUSE: case KEY.PLAY: case KEY.PAUSE: togglePause(); return true;
      case KEY.PRECH: previousChannel(); return true;
      case KEY.ENTER: if (isVodLike()) { togglePause(); return true; } fillInfo(); openBar(); return true;
      case KEY.TOOLS: fillInfo(); openBar(); return true;
      case KEY.YELLOW: if (state.kind === 'live') toggleFav(); return true;
      case KEY.INFO: fillInfo(); showOverlay(8000); return true;
    }
    return true;
  }

  return { init: init, play: play, close: close, handle: handle, isOpen: function () { return state.open; }, hasAVPlay: hasAVPlay };
})();
