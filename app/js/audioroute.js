/* How the app's sound reaches the TV's speakers or sound bar.
   Some Samsung TVs send a web page's ordinary <video>/<audio> sound only to the TV's own speaker,
   at a fixed low level, while the remote's volume and an external speaker (JBL, sound bar) stay out
   of it. Sound that the page plays through Web Audio, or through the script players (MSE), can take
   another way. The sound test in "فحص التشغيل" finds the way that works on this TV and saves it:
   'native' (the TV's player), 'mse' (script players first) or 'webaudio' (through Web Audio,
   with a volume boost; this needs the app's service, so the stream can be read by the page). */
var AudioRoute = (function () {
  var ctx = null;

  function path() { return Store.get('audioPath') || 'native'; }
  function setPath(p) { Store.set('audioPath', p); }
  function boost() { var b = Number(Store.get('audioBoost')); return b > 0 ? b : 1.8; }

  function ac() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (e) { return null; }
    }
    try { if (ctx.state === 'suspended' && ctx.resume) ctx.resume(); } catch (e) { /* ignore */ }
    return ctx;
  }

  /* Sends the element's sound through: 5.1 folded to stereo with the centre (voices) kept, a volume
     boost, and a limiter so loud parts don't crack. Once done, the element always plays this way. */
  function attach(el) {
    if (el._route) { ac(); return true; }
    var c = ac();
    if (!c) return false;
    try {
      var src = c.createMediaElementSource(el);
      var up = c.createGain();
      up.channelCount = 6; up.channelCountMode = 'explicit'; up.channelInterpretation = 'speakers';
      var split = c.createChannelSplitter(6), merge = c.createChannelMerger(2);
      src.connect(up); up.connect(split);
      // Web Audio's 5.1 order: L, R, C, LFE, SL, SR. Mono and stereo land on C or L/R by themselves.
      [[0, 0, 1], [1, 1, 1], [2, 0, 0.8], [2, 1, 0.8], [3, 0, 0.3], [3, 1, 0.3], [4, 0, 0.6], [5, 1, 0.6]].forEach(function (m) {
        var g = c.createGain(); g.gain.value = m[2];
        split.connect(g, m[0]); g.connect(merge, 0, m[1]);
      });
      var gain = c.createGain(); gain.gain.value = boost();
      var lim = c.createDynamicsCompressor();
      lim.threshold.value = -4; lim.knee.value = 4; lim.ratio.value = 16; lim.attack.value = 0.003; lim.release.value = 0.2;
      var an = c.createAnalyser(); an.fftSize = 1024;
      merge.connect(gain); gain.connect(lim); lim.connect(an); an.connect(c.destination);
      el._route = { gain: gain, an: an };
      return true;
    } catch (e) { console.log('[audio] ' + (e && e.message)); return false; }
  }

  function setBoost(b) {
    Store.set('audioBoost', b);
    U.$$('video, audio').forEach(function (el) { if (el._route) el._route.gain.gain.value = b; });
  }

  // Loudness now (0..1) of an element that plays through Web Audio, or -1 when it doesn't.
  function level(el) {
    if (!el || !el._route) return -1;
    var a = new Float32Array(el._route.an.fftSize);
    try { el._route.an.getFloatTimeDomainData(a); } catch (e) { return -1; }
    var m = 0;
    for (var i = 0; i < a.length; i++) { var v = Math.abs(a[i]); if (v > m) m = v; }
    return m;
  }

  /* A page can't take an element out of Web Audio again, so for a stream that the page may not
     read (no service), swap in a fresh copy of the element. */
  function fresh(el, bind) {
    var n = el.cloneNode(false);
    n.removeAttribute('src');
    n.removeAttribute('crossorigin');
    el.parentNode.replaceChild(n, el);
    if (bind) bind(n);
    return n;
  }

  /* Gets an element ready for a URL: returns the URL to play. */
  function prepare(el, url, opts) {
    opts = opts || {};
    if (opts.mse) {
      // The script players feed the element from the page itself, so Web Audio may always read it.
      var r = path() === 'webaudio' && attach(el);
      return { url: url, el: el, routed: !!r };
    }
    var want = path() === 'webaudio' && Net.proxy;
    if (want) {
      el.crossOrigin = 'anonymous';
      var u = opts.playlist ? Net.url(url, true) : Net.media(url);
      if (attach(el)) return { url: u, el: el, routed: true };
    }
    if (el._route) el = fresh(el, opts.bind);
    else el.removeAttribute('crossorigin');
    return { url: url, el: el, routed: false };
  }

  return { path: path, setPath: setPath, boost: boost, setBoost: setBoost, attach: attach, level: level, fresh: fresh, prepare: prepare, ac: ac };
})();
