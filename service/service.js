/*
 * Grinta IPTV background service for TizenBrew.
 * Runs inside the TizenBrew Node.js service sandbox (Node v4 on old TVs, newer on Tizen 7+),
 * so it is written in plain ES5 and uses only Node built-ins.
 *
 * 1) Local proxy on 127.0.0.1:8085 (TV only): lets the app read RSS, match data, Xtream API
 *    and M3U lists that do not send CORS headers. Only answers the app's own origin.
 * 2) Phone setup page on port 8086 (home Wi-Fi): type the subscription details on a phone,
 *    protected by a 6-digit code that is shown on the TV. Nothing is stored here: the TV app
 *    picks the details up once and they are cleared.
 */
'use strict';

var http = require('http');
var https = require('https');
var urlLib = require('url');
var zlib = require('zlib');
var os = require('os');
var querystring = require('querystring');

var VERSION = '2.9.6';
var phoneIcon = 'data:image/png;base64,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';
var phoneLogo = '<img alt="Grinta IPTV" width="76" height="76" style="display:block;margin:10px auto" src="' + phoneIcon + '">';
// A copy started by an older copy that found this newer code on GitHub (see the end of the file).
var IS_CHILD = typeof __sobhyChild !== 'undefined' && __sobhyChild === true;
var REPO = 'sobhypov/Sobhyiptv';
function newerVersion(a, b) {
  var x = String(a || '0').split('.'), y = String(b || '0').split('.');
  for (var i = 0; i < 3; i++) { var d = (Number(x[i]) || 0) - (Number(y[i]) || 0); if (d) return d > 0; }
  return false;
}
var STARTED = Date.now();
var PROXY_PORT = 8085;
var SETUP_PORT = 8086;
var ALLOWED_ORIGINS = ['http://127.0.0.1:8081', 'http://localhost:8081'];
var UA = 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 9.0) AppleWebKit/537.36 (KHTML, like Gecko) Version/9.0 TV Safari/537.36';

var state = {
  pin: newPin(),
  pending: null,
  wrong: 0,
  lockedUntil: 0
};

function newPin() {
  var s = '';
  for (var i = 0; i < 6; i++) s += Math.floor(Math.random() * 10);
  return s;
}

function lanIps() {
  var out = [];
  try {
    var ifs = os.networkInterfaces();
    Object.keys(ifs).forEach(function (name) {
      (ifs[name] || []).forEach(function (a) {
        var fam = a.family === 4 ? 'IPv4' : a.family;
        if (fam === 'IPv4' && !a.internal) out.push(a.address);
      });
    });
  } catch (e) { /* ignore */ }
  return out;
}

/* The app's page is served by TizenBrew on 127.0.0.1:8081, but the TV's web engine may send its
   origin as localhost, 127.0.0.1 with another port, "null" or an app:// address. Any of these comes
   from the TV itself; a page from the internet does not. */
function localOrigin(origin) {
  if (!origin || origin === 'null') return true;
  if (ALLOWED_ORIGINS.indexOf(origin) >= 0) return true;
  if (/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin)) return true;
  return /^(app|file|wgt|tizen|widget):/i.test(origin);
}
function corsHeaders(req) {
  var origin = req.headers.origin;
  var h = {};
  if (localOrigin(origin)) {
    h['Access-Control-Allow-Origin'] = origin && origin !== 'null' ? origin : '*';
    h['Vary'] = 'Origin';
  }
  return h;
}

function originAllowed(req) {
  // Media elements (video/img) send no Origin header; scripts from other sites do.
  return localOrigin(req.headers.origin);
}

function sendJson(req, res, code, obj) {
  var h = corsHeaders(req);
  h['Content-Type'] = 'application/json; charset=utf-8';
  h['Cache-Control'] = 'no-store';
  res.writeHead(code, h);
  res.end(JSON.stringify(obj));
}

function isHttpUrl(u) {
  return typeof u === 'string' && /^https?:\/\//i.test(u);
}

function request(target, redirectsLeft, cb, extra) {
  var opts;
  try { opts = urlLib.parse(target); } catch (e) { return cb(e); }
  if (opts.protocol !== 'http:' && opts.protocol !== 'https:') return cb(new Error('bad protocol'));
  opts.method = 'GET';
  opts.headers = {
    'User-Agent': UA,
    'Accept': '*/*',
    'Accept-Encoding': 'gzip, deflate'
  };
  if (extra) Object.keys(extra).forEach(function (k) { opts.headers[k] = extra[k]; });
  var lib = opts.protocol === 'https:' ? https : http;
  var req = lib.request(opts, function (resp) {
    var code = resp.statusCode;
    if (code >= 300 && code < 400 && resp.headers.location && redirectsLeft > 0) {
      resp.resume();
      var next = urlLib.resolve(target, resp.headers.location);
      return request(next, redirectsLeft - 1, cb, extra);
    }
    cb(null, resp, target);
  });
  req.setTimeout(25000, function () { req.abort(); });
  req.on('error', function (e) { cb(e); });
  req.end();
}

function decoded(resp) {
  var enc = (resp.headers['content-encoding'] || '').toLowerCase();
  if (enc === 'gzip') return resp.pipe(zlib.createGunzip());
  if (enc === 'deflate') return resp.pipe(zlib.createInflate());
  return resp;
}

function proxyUrl(u) {
  return 'http://127.0.0.1:' + PROXY_PORT + '/proxy?rw=1&url=' + encodeURIComponent(u);
}

function rewritePlaylist(text, base) {
  return text.split(/\r?\n/).map(function (line) {
    var t = line.trim();
    if (!t) return line;
    if (t.charAt(0) === '#') {
      return line.replace(/URI="([^"]+)"/g, function (m, u) {
        return 'URI="' + proxyUrl(urlLib.resolve(base, u)) + '"';
      });
    }
    return proxyUrl(urlLib.resolve(base, t));
  }).join('\n');
}

function handleProxy(req, res, q) {
  var target = q.url;
  if (!isHttpUrl(target)) return sendJson(req, res, 400, { error: 'bad url' });
  request(target, 5, function (err, resp, finalUrl) {
    if (err) return sendJson(req, res, 502, { error: String(err && err.message || err) });
    var ctype = resp.headers['content-type'] || 'application/octet-stream';
    var isPlaylist = q.rw === '1' && (/mpegurl/i.test(ctype) || /\.m3u8(\?|$)/i.test(urlLib.parse(finalUrl).pathname || ''));
    var h = corsHeaders(req);
    h['Cache-Control'] = 'no-store';
    if (isPlaylist) {
      var chunks = [];
      var body = decoded(resp);
      body.on('data', function (c) { chunks.push(c); });
      body.on('end', function () {
        var text = Buffer.concat(chunks).toString('utf8');
        h['Content-Type'] = 'application/vnd.apple.mpegurl';
        res.writeHead(resp.statusCode, h);
        res.end(rewritePlaylist(text, finalUrl));
      });
      body.on('error', function () { res.end(); });
      return;
    }
    h['Content-Type'] = ctype;
    h['X-Final-Url'] = finalUrl;
    res.writeHead(resp.statusCode, h);
    var stream = decoded(resp);
    stream.on('error', function () { try { res.end(); } catch (e) { /* ignore */ } });
    stream.pipe(res);
    req.on('close', function () { try { resp.destroy(); } catch (e) { /* ignore */ } });
  });
}

/*
 * /media: passes a video or audio stream through unchanged, with seeking (Range) and a header that
 * lets the app run the sound through its volume booster. Media with no such header can be played,
 * but the TV gives the app silence if it tries to boost it.
 */
function handleMedia(req, res, q) {
  var target = q.url;
  if (!isHttpUrl(target)) return sendJson(req, res, 400, { error: 'bad url' });
  var extra = { 'Accept-Encoding': 'identity' };
  if (req.headers.range) extra.Range = req.headers.range;
  request(target, 5, function (err, resp, finalUrl) {
    if (err) return sendJson(req, res, 502, { error: String(err && err.message || err) });
    var h = corsHeaders(req);
    h['Cache-Control'] = 'no-store';
    ['content-type', 'content-length', 'content-range', 'accept-ranges'].forEach(function (k) { if (resp.headers[k]) h[k] = resp.headers[k]; });
    if (!h['content-type']) h['content-type'] = 'application/octet-stream';
    if (h['Access-Control-Allow-Origin']) h['Access-Control-Expose-Headers'] = 'Content-Length, Content-Range, Accept-Ranges';
    res.writeHead(resp.statusCode, h);
    resp.on('error', function () { try { res.end(); } catch (e) { /* ignore */ } });
    resp.pipe(res);
    req.on('close', function () { try { resp.destroy(); } catch (e) { /* ignore */ } });
  }, extra);
}

/*
 * /json-top: fetches a big JSON array (for example every movie on an Xtream server), sorts it by a
 * numeric field and returns only the newest items with the fields the app needs. This keeps a list of
 * tens of thousands of titles off the TV's interface thread.
 */
function handleJsonTop(req, res, q) {
  var target = q.url;
  if (!isHttpUrl(target)) return sendJson(req, res, 400, { error: 'bad url' });
  var field = String(q.sort || 'added').replace(/[^\w]/g, '');
  var limit = Math.max(1, Math.min(100, Number(q.limit) || 20));
  var keep = String(q.fields || '').split(',').filter(Boolean);
  var cats = q.cats ? String(q.cats).split(',').filter(Boolean) : null;
  request(target, 5, function (err, resp) {
    if (err) return sendJson(req, res, 502, { error: String(err && err.message || err) });
    var chunks = [];
    var size = 0;
    var body = decoded(resp);
    body.on('data', function (c) {
      size += c.length;
      if (size > 80 * 1024 * 1024) { body.destroy(); return; }
      chunks.push(c);
    });
    body.on('error', function () { sendJson(req, res, 502, { error: 'read error' }); });
    body.on('end', function () {
      var arr;
      try { arr = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { return sendJson(req, res, 502, { error: 'bad json' }); }
      if (!Array.isArray(arr)) return sendJson(req, res, 200, []);
      if (cats) arr = arr.filter(function (it) { return it && cats.indexOf(String(it.category_id)) >= 0; });
      arr.sort(function (a, b) { return (Number(b && b[field]) || 0) - (Number(a && a[field]) || 0); });
      var out = arr.slice(0, limit).map(function (it) {
        if (!keep.length) return it;
        var o = {};
        keep.forEach(function (k) { if (it && it[k] !== undefined) o[k] = it[k]; });
        return o;
      });
      sendJson(req, res, 200, out);
    });
  });
}

/* --- fuzzy (copied from app/js/fuzzy.js by the build) --- */
/* Smart search shared by the app and the TV service: Arabic letter forms, any part of a word, small typos. */
var Fuzzy = (function () {
  function norm(s) {
    return String(s == null ? '' : s).toLowerCase()
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .replace(/[إأآٱا]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
      .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 1632); })
      .replace(/[^0-9a-z\u0621-\u064A]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  /* Smallest number of edits that turns q into any part of t (free start and end in t). */
  function partialDistance(q, t, max) {
    var m = q.length, n = t.length, i, j, pp = [], prev = [], cur = [], best = m;
    for (i = 0; i <= m; i++) prev[i] = i;
    for (j = 1; j <= n; j++) {
      cur[0] = 0;
      for (i = 1; i <= m; i++) {
        var cost = q.charCodeAt(i - 1) === t.charCodeAt(j - 1) ? 0 : 1;
        var v = Math.min(prev[i] + 1, cur[i - 1] + 1, prev[i - 1] + cost);
        // Two swapped letters count as one mistake.
        if (i > 1 && j > 1 && q.charCodeAt(i - 1) === t.charCodeAt(j - 2) && q.charCodeAt(i - 2) === t.charCodeAt(j - 1)) v = Math.min(v, pp[i - 2] + 1);
        cur[i] = v;
      }
      if (cur[m] < best) best = cur[m];
      if (best === 0) return 0;
      var tmp = pp; pp = prev; prev = cur; cur = tmp;
    }
    return best <= max ? best : -1;
  }

  /* Scores how well a name fits the query. 0 means no match. */
  function score(nq, nt) {
    if (!nq || !nt) return 0;
    var pos = nt.indexOf(nq);
    if (pos >= 0) {
      var s = 100 - Math.min(pos, 30);
      if (pos === 0) s += 20; else if (nt.charAt(pos - 1) === ' ') s += 10;
      if (nt.length === nq.length) s += 15;
      return s;
    }
    var words = nq.split(' ');
    if (words.length > 1 && words.every(function (w) { return nt.indexOf(w) >= 0; })) return 70;
    var cq = nq.replace(/ /g, ''), ct = nt.replace(/ /g, '');
    if (cq.length >= 3 && ct.indexOf(cq) >= 0) return 65;
    if (cq.length >= 4) {
      var max = cq.length >= 8 ? 2 : 1;
      var d = partialDistance(cq, ct, max);
      if (d >= 0) return 50 - d * 12;
    }
    return 0;
  }

  /* Returns items sorted by match quality. getName reads the text to search in each item. */
  function search(items, q, getName, limit) {
    var nq = norm(q);
    if (!nq) return [];
    var out = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var nt = it._n || (it._n = norm(getName(it)));
      var s = score(nq, nt);
      if (s > 0) out.push({ it: it, s: s });
    }
    out.sort(function (a, b) { return b.s - a.s || a.it._n.length - b.it._n.length; });
    return out.slice(0, limit || 60).map(function (x) { return x.it; });
  }

  /* Wraps the matched part of a name in <mark> for display. */
  function highlight(name, q, esc) {
    var nq = norm(q), raw = String(name || '');
    if (!nq) return esc(raw);
    // Map each kept character of the normalized text back to its place in the original.
    var map = [], flat = '', lastSpace = true;
    for (var i = 0; i < raw.length; i++) {
      var c = norm(raw.charAt(i));
      if (!c) { if (!lastSpace) { flat += ' '; map.push(i); lastSpace = true; } continue; }
      flat += c; map.push(i); lastSpace = false;
    }
    var p = flat.indexOf(nq);
    if (p < 0) return esc(raw);
    var a = map[p], b = map[Math.min(p + nq.length - 1, map.length - 1)] + 1;
    return esc(raw.slice(0, a)) + '<mark>' + esc(raw.slice(a, b)) + '</mark>' + esc(raw.slice(b));
  }

  return { norm: norm, score: score, search: search, highlight: highlight, partialDistance: partialDistance };
})();
/* --- end fuzzy --- */

/*
 * /json-search: smart search over a big JSON list (every movie or series on an Xtream server).
 * The list is kept in memory for 20 minutes so typing stays quick.
 */
var searchCache = {};
function fetchJsonArray(target, cb) {
  var hit = searchCache[target];
  if (hit && Date.now() - hit.at < 20 * 60 * 1000) return cb(null, hit.arr);
  if (hit && hit.waiting) { hit.waiting.push(cb); return; }
  var entry = searchCache[target] = { at: 0, arr: null, waiting: [cb] };
  function done(err, arr) {
    var w = entry.waiting; entry.waiting = null;
    if (err) delete searchCache[target]; else { entry.arr = arr; entry.at = Date.now(); }
    var keys = Object.keys(searchCache);
    if (keys.length > 3) keys.sort(function (a, b) { return searchCache[a].at - searchCache[b].at; }).slice(0, keys.length - 3).forEach(function (k) { if (!searchCache[k].waiting) delete searchCache[k]; });
    w.forEach(function (f) { f(err, arr); });
  }
  request(target, 5, function (err, resp) {
    if (err) return done(err);
    var chunks = [], size = 0, body = decoded(resp);
    body.on('data', function (c) { size += c.length; if (size > 80 * 1024 * 1024) { body.destroy(); return; } chunks.push(c); });
    body.on('error', function () { done(new Error('read error')); });
    body.on('end', function () {
      var arr;
      try { arr = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { return done(new Error('bad json')); }
      done(null, Array.isArray(arr) ? arr : []);
    });
  });
}

function handleJsonSearch(req, res, q) {
  var target = q.url;
  if (!isHttpUrl(target)) return sendJson(req, res, 400, { error: 'bad url' });
  var limit = Math.max(1, Math.min(120, Number(q.limit) || 40));
  var keep = String(q.fields || '').split(',').filter(Boolean);
  var key = String(q.key || 'name').replace(/[^\w]/g, '');
  fetchJsonArray(target, function (err, arr) {
    if (err) return sendJson(req, res, 502, { error: String(err && err.message || err) });
    var found;
    if (q.multi) {
      // Several exact titles at once (used to find recommended titles on the user's server).
      arr.forEach(function (it) { if (it && it._n === undefined) it._n = Fuzzy.norm(it[key]); });
      found = String(q.q || '').split('|').slice(0, 120).map(function (name) {
        var nq = Fuzzy.norm(name);
        if (nq.length < 2) return null;
        var hit = null;
        for (var i = 0; i < arr.length && !hit; i++) { var n = arr[i] && arr[i]._n; if (n === nq) hit = arr[i]; }
        for (var j = 0; j < arr.length && !hit && nq.length >= 4; j++) {
          var m = arr[j] && arr[j]._n;
          if (!m) continue;
          var p = m.indexOf(nq);
          if (p >= 0 && (p === 0 || m.charAt(p - 1) === ' ') && (p + nq.length === m.length || m.charAt(p + nq.length) === ' ')) hit = arr[j];
        }
        return hit;
      });
    } else {
      found = Fuzzy.search(arr, String(q.q || '').slice(0, 60), function (it) { return it && it[key]; }, limit);
    }
    sendJson(req, res, 200, found.map(function (it) {
      if (!it) return null;
      if (!keep.length) return it;
      var o = {};
      keep.forEach(function (k) { if (it[k] !== undefined) o[k] = it[k]; });
      return o;
    }));
  });
}

var proxyServer = http.createServer(function (req, res) {
  if (!originAllowed(req)) {
    res.writeHead(403);
    return res.end();
  }
  var parsed = urlLib.parse(req.url, true);
  var q = parsed.query || {};
  if (req.method === 'OPTIONS') {
    var h = corsHeaders(req);
    h['Access-Control-Allow-Methods'] = 'GET, POST';
    h['Access-Control-Allow-Headers'] = 'Content-Type';
    res.writeHead(204, h);
    return res.end();
  }
  switch (parsed.pathname) {
    case '/ping':
      return sendJson(req, res, 200, { ok: true, version: VERSION, node: process.version, up: Math.round((Date.now() - STARTED) / 1000) });
    case '/shutdown':
      // A newer copy of this service asks this one (from an earlier launch) to free the ports.
      // Only a newer copy may do that, so an old copy started later can't push this one out.
      sendJson(req, res, 200, { ok: true, version: VERSION });
      if (newerVersion(String(q.from || ''), VERSION)) setTimeout(stopAll, 100);
      return;
    case '/media':
      return handleMedia(req, res, q);
    case '/proxy':
      return handleProxy(req, res, q);
    case '/json-top':
      return handleJsonTop(req, res, q);
    case '/json-search':
      return handleJsonSearch(req, res, q);
    case '/remote-wait':
      return handleRemoteWait(req, res);
    case '/ads-share':
      if (req.method !== 'POST') { res.writeHead(405); return res.end(); }
      return handleAdsShare(req, res);
    case '/probe':
      return handleProbe(req, res, q);
    case '/logos':
      return handleLogos(req, res, q);
    case '/logos-status':
      return sendJson(req, res, 200, { loaded: !!logoDb.map, loading: !!logoDb.loading, count: logoDb.count, error: logoDb.error, at: logoDb.at });
    case '/remote-tokens':
      // The app keeps the phones' sign-ins on the TV, so a phone stays linked after the service restarts.
      if (req.method === 'POST') {
        var body = '';
        req.on('data', function (c) { body += c; if (body.length > 20000) { body = ''; req.destroy(); } });
        req.on('end', function () {
          try {
            var t = JSON.parse(body || '{}').tokens || {};
            Object.keys(t).slice(0, 10).forEach(function (k) { if (/^[a-f0-9]{20,64}$/.test(k) && Number(t[k]) > Date.now()) remote.tokens[k] = Number(t[k]); });
          } catch (e) { /* ignore */ }
          sendJson(req, res, 200, { ok: true });
        });
        return;
      }
      return sendJson(req, res, 200, { tokens: remote.tokens });
    case '/diag-share':
      if (req.method !== 'POST') { res.writeHead(405); return res.end(); }
      return handleDiagShare(req, res);
    case '/setup-info':
      return sendJson(req, res, 200, { pin: state.pin, ips: lanIps(), port: SETUP_PORT });
    case '/setup-pending':
      var p = state.pending;
      state.pending = null;
      return sendJson(req, res, 200, p || {});
    default:
      res.writeHead(404);
      return res.end();
  }
});

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function page(body) {
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<link rel="icon" href="' + phoneIcon + '"><link rel="apple-touch-icon" href="' + phoneIcon + '"><title>Grinta IPTV - إعداد الاشتراك</title><style>' +
    'body{font-family:Tahoma,Arial,sans-serif;background:#0d1321;color:#eef;margin:0;padding:18px}' +
    'h1{font-size:22px}label{display:block;margin:14px 0 6px;color:#9fb3d9}' +
    'input,select{width:100%;box-sizing:border-box;padding:12px;font-size:17px;border-radius:10px;border:1px solid #33415c;background:#18223a;color:#fff;direction:ltr}' +
    'button{margin-top:20px;width:100%;padding:14px;font-size:18px;border:0;border-radius:10px;background:#2f80ed;color:#fff}' +
    '.box{max-width:520px;margin:auto}.note{color:#9fb3d9;font-size:14px;line-height:1.7}.ok{color:#6fcf97}.err{color:#eb5757}' +
    '</style></head><body><div class="box">' + phoneLogo + '' + body + '</div></body></html>';
}

function formPage(msg, pin) {
  return page(
    '<h1>Grinta IPTV: بيانات الاشتراك</h1>' +
    (msg ? '<p class="err">' + esc(msg) + '</p>' : '') +
    '<p class="note">اكتب الرمز اللي ظاهر على شاشة التليفزيون في صفحة الإعدادات. البيانات بتروح للتليفزيون بس، ومش بتتحفظ هنا.</p>' +
    '<form method="post" action="/submit">' +
    '<label>الرمز اللي على الشاشة</label><input name="pin" inputmode="numeric" autocomplete="off" required value="' + esc(pin || '') + '">' +
    '<label>نوع الاشتراك</label><select name="type"><option value="xtream">Xtream Codes (سيرفر + اسم + باسورد)</option><option value="m3u">رابط M3U</option></select>' +
    '<label>اسم للاشتراك (اختياري)</label><input name="name" placeholder="اشتراكي">' +
    '<label>رابط السيرفر (Xtream)</label><input name="server" placeholder="http://example.com:8080" autocapitalize="off">' +
    '<label>اسم المستخدم (Xtream)</label><input name="username" autocapitalize="off" autocomplete="off">' +
    '<label>الباسورد (Xtream)</label><input name="password" type="password" autocomplete="off">' +
    '<label>رابط M3U</label><input name="url" placeholder="http://.../get.php?..." autocapitalize="off">' +
    '<button type="submit">ابعت للتليفزيون</button></form>'
  );
}

function readBody(req, cb) {
  var data = '';
  req.on('data', function (c) {
    data += c;
    if (data.length > 20000) { data = ''; req.destroy(); }
  });
  req.on('end', function () { cb(querystring.parse(data)); });
}


/* ---------- phone remote ---------- */
var remote = { tokens: {}, queue: [], waiters: [] };
function newToken() {
  try { return require('crypto').randomBytes(18).toString('hex'); } catch (e) { return String(Math.random()).slice(2) + String(Date.now()); }
}
function cookieToken(req) {
  var m = /(?:^|;\s*)sobhy_remote=([a-f0-9]+)/.exec(req.headers.cookie || '');
  var t = m && remote.tokens[m[1]];
  return t && t > Date.now() ? m[1] : null;
}
function pushRemote(ev) {
  remote.queue.push(ev);
  if (remote.queue.length > 40) remote.queue.shift();
  var w = remote.waiters; remote.waiters = [];
  w.forEach(function (f) { f(); });
}
/* The app asks for phone presses with a long poll (answers at once when something is waiting). */
function handleRemoteWait(req, res) {
  var done = false;
  function flush() {
    if (done) return;
    done = true;
    clearTimeout(t);
    var evs = remote.queue; remote.queue = [];
    sendJson(req, res, 200, evs);
  }
  if (remote.queue.length) return flush();
  var t = setTimeout(flush, 25000);
  remote.waiters.push(flush);
  req.on('close', function () { done = true; clearTimeout(t); });
}

var REMOTE_KEYS = ['up', 'down', 'left', 'right', 'ok', 'back', 'home', 'menu', 'play', 'stop', 'ff', 'rw', 'chup', 'chdown', 'red', 'green', 'yellow', 'blue', 'volup', 'voldown', 'mute', 'search', 'radio', 'matches',
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

function remotePage() {
  var b = function (k, label, cls) { return '<button data-k="' + k + '" class="' + (cls || '') + '">' + label + '</button>'; };
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">' +
    '<link rel="icon" href="' + phoneIcon + '"><link rel="apple-touch-icon" href="' + phoneIcon + '"><title>Grinta IPTV ريموت</title><style>' +
    'body{margin:0;font-family:Tahoma,Arial,sans-serif;background:radial-gradient(circle at 50% 0,#22283a,#0b0d14 70%);color:#eef;min-height:100vh;-webkit-user-select:none;user-select:none}' +
    '.w{max-width:420px;margin:auto;padding:16px}h1{font-size:18px;text-align:center;margin:6px 0 14px;color:#9fb3d9}' +
    'button{border:0;border-radius:16px;background:#1c2234;color:#fff;font-size:18px;padding:14px 0;box-shadow:0 2px 0 #0007;touch-action:manipulation}' +
    'button:active{transform:scale(.95);background:#2f80ed}' +
    '.pad{position:relative;width:260px;height:260px;margin:10px auto 18px;border-radius:50%;background:#161b2a;box-shadow:inset 0 0 0 2px #2a3350}' +
    '.pad button{position:absolute;width:80px;height:80px;border-radius:50%;background:transparent;box-shadow:none;font-size:26px}' +
    '.pad .u{top:4px;left:90px}.pad .d{bottom:4px;left:90px}.pad .l{left:4px;top:90px}.pad .r{right:4px;top:90px}' +
    '.pad .ok{left:75px;top:75px;width:110px;height:110px;background:#2f80ed;font-size:22px;font-weight:bold}' +
    '.g{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:10px}.g4{grid-template-columns:repeat(4,1fr)}' +
    '.red{background:#c0392b}.green{background:#27ae60}.yellow{background:#d4ac0d;color:#111}.blue{background:#2e86de}' +
    '.t{display:flex;gap:8px;margin:14px 0}.t input{flex:1;padding:14px;border-radius:14px;border:1px solid #33415c;background:#141a2a;color:#fff;font-size:17px}' +
    '.t button{padding:0 18px;background:#2f80ed}.n{color:#9fb3d9;font-size:13px;text-align:center;line-height:1.7}' +
    '</style></head><body><div class="w">' + phoneLogo + '<h1>ريموت Grinta IPTV</h1>' +
    '<div class="t"><input id="q" placeholder="اكتب بحث أو أي نص وابعته للتليفزيون"><button id="send">ابعت</button></div>' +
    '<div id="touchpad" style="touch-action:none;background:#182741;border:1px dashed #7189ac;padding:32px 8px;text-align:center;border-radius:18px">اسحب للتنقل · المس للاختيار</div>' +
    '<div class="pad">' + b('up', '▲', 'u') + b('left', '◀', 'l') + b('ok', 'OK', 'ok') + b('right', '▶', 'r') + b('down', '▼', 'd') + '</div>' +
    '<div class="g">' + b('back', 'رجوع') + b('home', 'الرئيسية') + b('menu', 'القائمة') + '</div>' +
    '<div class="g">' + b('rw', '⏪') + b('play', '⏯') + b('ff', '⏩') + '</div>' +
    '<div class="g">' + b('chdown', 'CH −') + b('mute', 'كتم') + b('chup', 'CH +') + '</div>' +
    '<div class="g">' + b('voldown', 'صوت −') + b('search', 'بحث') + b('volup', 'صوت +') + '</div>' +
    '<div class="g g4">' + b('red', '', 'red') + b('green', '', 'green') + b('yellow', '', 'yellow') + b('blue', '', 'blue') + '</div>' +
    '<div class="g">' + b('matches', 'الماتشات') + b('radio', 'الراديو') + b('stop', 'إيقاف') + '</div>' +
    '<a href="/remote/ads" style="display:block;text-align:center;padding:14px;border-radius:16px;background:#2a2140;color:#ffd27a;text-decoration:none;font-size:18px;margin:6px 0 10px">إعلانات الشريط اللي تحت</a>' +
    '<a href="/remote/keys" style="display:block;text-align:center;padding:14px;border-radius:16px;background:#1c2a3a;color:#9fd3ff;text-decoration:none;font-size:18px;margin:6px 0 10px">مفاتيح التقييمات (TMDB وOMDb)</a>' +
    '<a href="/remote/diag" style="display:block;text-align:center;padding:14px;border-radius:16px;background:#1c2234;color:#cfe;text-decoration:none;font-size:18px;margin:6px 0 10px">نتيجة فحص التشغيل</a>' +
    '<p class="n">الموبايل لازم يكون على نفس الواي فاي بتاع التليفزيون، والتطبيق مفتوح.</p></div>' +
    '<script>function k(x){if(navigator.vibrate)navigator.vibrate(15);fetch("/remote/key",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:"k="+encodeURIComponent(x)}).then(function(r){if(r.status===401)location.reload()})}' +
    'var pad=document.getElementById("touchpad"),originTouch;' +
    'pad.ontouchstart=function(e){originTouch=e.touches.length===1?e.touches[0]:null};' +
    'pad.ontouchend=function(e){if(!originTouch)return;var t=e.changedTouches[0],x=t.clientX-originTouch.clientX,y=t.clientY-originTouch.clientY;originTouch=null;k(Math.max(Math.abs(x),Math.abs(y))<20?"ok":Math.abs(x)>Math.abs(y)?(x>0?"right":"left"):(y>0?"down":"up"))};' +
    'document.querySelectorAll("button[data-k]").forEach(function(b){b.addEventListener("click",function(){k(b.getAttribute("data-k"))})});' +
    'function s(){var v=document.getElementById("q").value.trim();if(!v)return;fetch("/remote/text",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:"t="+encodeURIComponent(v)}).then(function(r){if(r.status===401)location.reload()});document.getElementById("q").value=""}' +
    'document.getElementById("send").onclick=s;document.getElementById("q").addEventListener("keydown",function(e){if(e.key==="Enter")s()});</script></body></html>';
}

function remoteLogin(msg, pin) {
  return page('<h1>ريموت Grinta IPTV</h1>' + (msg ? '<p class="err">' + esc(msg) + '</p>' : '') +
    '<p class="note">اكتب الرمز اللي ظاهر على التليفزيون في الإعدادات ← ريموت الموبايل. هتحتاجه مرة واحدة على الموبايل ده.</p>' +
    '<form method="post" action="/remote/login"><label>الرمز</label><input name="pin" inputmode="numeric" autocomplete="off" required value="' + esc(pin || '') + '"><button type="submit">ادخل</button></form>');
}

function handleRemote(req, res, parsed, send) {
  var p = parsed.pathname;
  if (req.method === 'GET' && p === '/remote') {
    if (cookieToken(req)) return send(200, remotePage());
    return send(200, remoteLogin('', String((parsed.query && parsed.query.pin) || '').replace(/\D/g, '').slice(0, 6)));
  }
  if (req.method === 'POST' && p === '/remote/login') {
    return readBody(req, function (f) {
      var now = Date.now();
      if (now < state.lockedUntil) return send(429, remoteLogin('محاولات كتير غلط. استنى 5 دقايق وجرب تاني.'));
      if (String(f.pin || '').trim() !== state.pin) {
        state.wrong++;
        if (state.wrong >= 5) { state.wrong = 0; state.lockedUntil = now + 5 * 60 * 1000; state.pin = newPin(); }
        return send(403, remoteLogin('الرمز غلط. بص على شاشة التليفزيون واكتبه تاني.'));
      }
      state.wrong = 0;
      state.pin = newPin();
      var tok = newToken();
      var keys = Object.keys(remote.tokens);
      if (keys.length >= 10) delete remote.tokens[keys[0]];
      remote.tokens[tok] = now + 365 * 86400000;
      res.writeHead(303, { 'Set-Cookie': 'sobhy_remote=' + tok + '; Max-Age=31536000; HttpOnly; SameSite=Strict; Path=/', Location: '/remote', 'Cache-Control': 'no-store' });
      return res.end();
    });
  }
  if (req.method === 'POST' && (p === '/remote/key' || p === '/remote/text')) {
    if (!cookieToken(req)) { res.writeHead(401); return res.end(); }
    return readBody(req, function (f) {
      if (p === '/remote/key') {
        var k = String(f.k || '');
        if (REMOTE_KEYS.indexOf(k) < 0) { res.writeHead(400); return res.end(); }
        pushRemote({ type: 'key', k: k });
      } else {
        var t = String(f.t || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120);
        if (t) pushRemote({ type: 'text', t: t });
      }
      res.writeHead(204, { 'Cache-Control': 'no-store' });
      res.end();
    });
  }
  return false;
}

/* ---------- channel logos from the iptv-org database ---------- */
var logoDb = { at: 0, map: null, loading: null, error: '', count: 0 };
function logoKey(name) {
  return String(name || '').toLowerCase()
    .replace(/\b(fhd|uhd|hd|sd|4k|8k|hq|lq|low|mini|nano|pure|h\.?265|hevc|h264|\d+(\.\d+)?\s?(k|m|mb|kb|fps)|\d\/\d+m|vip|backup|live|ar|arabic|en|fr|tv)\b/g, ' ')
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, '')
    .replace(/sport(?!s)/g, 'sports');
}
function loadLogoDb(cb) {
  if (logoDb.map && Date.now() - logoDb.at < 24 * 3600000) return cb(null, logoDb.map);
  if (logoDb.loading) return logoDb.loading.push(cb);
  logoDb.loading = [cb];
  request('https://iptv-org.github.io/api/logos.json', 3, function (err, resp) {
    var done = function (e, m) { logoDb.error = e ? String(e && e.message || e) : ''; var l = logoDb.loading || []; logoDb.loading = null; l.forEach(function (f) { f(e, m); }); };
    if (err) return done(err);
    var chunks = [];
    var body = decoded(resp);
    body.on('data', function (c) { chunks.push(c); });
    body.on('error', function (e) { done(e); });
    body.on('end', function () {
      try {
        var arr = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        var map = {};
        arr.forEach(function (l) {
          if (!l || !l.channel || !l.url || l.feed) return;
          var k = logoKey(String(l.channel).split('.')[0].replace(/([a-z])([A-Z0-9])/g, '$1 $2'));
          var cur = map[k];
          var score = (l.in_use ? 2 : 0) + (/png|svg|webp/i.test(l.format || '') ? 1 : 0) + ((l.width || 0) >= 200 ? 1 : 0);
          if (!cur || score > cur.s) map[k] = { u: l.url, s: score };
          // Also file it without a region ending (beINSports1MENA -> beinsports1), as a weaker match.
          var k2 = k.replace(/(mena|arabia|arabic|middleeast|me|egypt|eg|ksa|uae|international|intl|max)$/, '');
          if (k2 && k2 !== k && (!map[k2] || map[k2].s < score - 1)) map[k2] = { u: l.url, s: score - 1 };
        });
        logoDb.map = map; logoDb.at = Date.now(); logoDb.count = arr.length;
        done(null, map);
      } catch (e) { done(e); }
    });
  });
}
function handleLogos(req, res, q) {
  var names = String(q.n || '').split('|').slice(0, 300);
  loadLogoDb(function (err, map) {
    // _ok tells the app whether the list could be read; without it the app tries again later.
    if (err || !map) return sendJson(req, res, 200, { _ok: false, _error: logoDb.error });
    var out = { _ok: true };
    names.forEach(function (n) {
      var k = logoKey(n);
      var hit = map[k];
      if (!hit && /sports\d/.test(k)) hit = map[k.replace('sports', 'sport')];
      if (hit) out[n] = hit.u;
    });
    sendJson(req, res, 200, out);
  });
}

/* ---------- playback check ---------- */
var diagState = null;
function hostOf(u) { try { return urlLib.parse(u).hostname || ''; } catch (e) { return ''; } }
/* Asks a stream address for its first bytes and reports the answer code, then hangs up. */
function handleProbe(req, res, q) {
  var target = q.url;
  if (!isHttpUrl(target)) return sendJson(req, res, 400, { error: 'bad url' });
  var answered = false;
  request(target, 5, function (err, resp, finalUrl) {
    if (answered) return;
    answered = true;
    if (err) return sendJson(req, res, 200, { status: 'error', error: String(err && (err.code || err.message) || err).slice(0, 80) });
    var out = { status: resp.statusCode, type: String(resp.headers['content-type'] || '').slice(0, 60) };
    if (hostOf(finalUrl) !== hostOf(target)) out.redirect = hostOf(finalUrl);
    try { resp.destroy(); } catch (e) { /* ignore */ }
    sendJson(req, res, 200, out);
  });
}
function handleDiagShare(req, res) {
  var data = '';
  req.on('data', function (c) { data += c; if (data.length > 100000) { data = ''; req.destroy(); } });
  req.on('end', function () {
    try {
      var j = JSON.parse(data || '{}');
      diagState = { at: Number(j.at) || Date.now(), app: String(j.app || '').slice(0, 20), service: VERSION,
        items: (Array.isArray(j.items) ? j.items : []).slice(0, 80).map(function (r) {
          return r.section ? { section: String(r.section).slice(0, 120) } : { name: String(r.name || '').slice(0, 120), ok: !!r.ok, why: String(r.why || '').slice(0, 200) };
        }) };
    } catch (e) { /* ignore */ }
    sendJson(req, res, 200, { ok: true });
  });
}
function diagPage() {
  var rows = diagState ? diagState.items.map(function (r) {
    if (r.section) return '<h2>' + esc(r.section) + '</h2>';
    return '<div class="r ' + (r.ok ? 'ok' : 'bad') + '"><b>' + (r.ok ? '✓' : '✗') + '</b> ' + esc(r.name) + '<div class="w">' + esc(r.why) + '</div></div>';
  }).join('') : '<p class="n">لسه مفيش فحص. على التليفزيون: الإعدادات ← فحص التشغيل.</p>';
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="' + phoneIcon + '"><link rel="apple-touch-icon" href="' + phoneIcon + '"><title>Grinta IPTV فحص</title><style>' +
    'body{margin:0;font-family:Tahoma,Arial,sans-serif;background:#0b0d14;color:#eef}.w0{max-width:520px;margin:auto;padding:16px}a{color:#7cc4ff}h2{font-size:15px;color:#9fb3d9;margin:18px 0 6px}' +
    '.r{background:#151a28;border-radius:12px;padding:10px 12px;margin:6px 0}.r.ok b{color:#6fcf97}.r.bad b{color:#ff7b7b}.w{font-size:13px;color:#a8b3cc;margin-top:4px;direction:auto}.n{color:#9fb3d9}</style></head><body><div class="w0">' + phoneLogo + '' +
    '<p><a href="/remote">← الريموت</a></p><h1>نتيجة فحص التشغيل</h1>' + (diagState ? '<p class="n">' + esc(new Date(diagState.at).toString().slice(0, 24)) + ' · التطبيق ' + esc(diagState.app) + ' · الخدمة ' + esc(diagState.service) + '</p>' : '') +
    rows + '</div></body></html>';
}

/* ---------- rating keys from the phone (typed on the phone, kept on the TV only) ---------- */
function keysPage(msg) {
  return page('<p><a href="/remote">← الريموت</a></p><h1>مفاتيح التقييمات</h1>' + (msg ? '<p class="ok">' + esc(msg) + '</p>' : '') +
    '<p class="note">الزق المفتاح هنا بدل ما تكتبه بالريموت. بيتبعت للتليفزيون ويتحفظ عليه بس. سيب الخانة فاضية لو مش عايز تغيّرها.</p>' +
    '<form method="post" action="/remote/keys"><label>مفتاح TMDB (API Key)</label><input name="tmdb" autocomplete="off" autocapitalize="off" spellcheck="false" dir="ltr">' +
    '<label>مفتاح OMDb</label><input name="omdb" autocomplete="off" autocapitalize="off" spellcheck="false" dir="ltr"><button type="submit">ابعت للتليفزيون</button></form>');
}
function handleKeysPhone(req, res, parsed, send) {
  if (!cookieToken(req)) { res.writeHead(303, { Location: '/remote' }); return res.end(); }
  if (req.method === 'GET') return send(200, keysPage(parsed.query && parsed.query.ok ? 'اتبعت للتليفزيون' : ''));
  return readBody(req, function (f) {
    var clean = function (k) { return String(k || '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 300); };
    var ev = { type: 'keys' }, any = false;
    if (clean(f.tmdb)) { ev.tmdb = clean(f.tmdb); any = true; }
    if (clean(f.omdb)) { ev.omdb = clean(f.omdb); any = true; }
    if (any) pushRemote(ev);
    res.writeHead(303, { Location: '/remote/keys?ok=1', 'Cache-Control': 'no-store' });
    res.end();
  });
}

/* ---------- ads (owner's ticker) ---------- */
var adsState = { ads: [], mode: 'news', json: '', edit: '' };
function cleanAd(t) { return String(t == null ? '' : t).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220); }
function handleAdsShare(req, res) {
  var data = '';
  req.on('data', function (c) { data += c; if (data.length > 60000) { data = ''; req.destroy(); } });
  req.on('end', function () {
    try {
      var j = JSON.parse(data || '{}');
      adsState.ads = (Array.isArray(j.ads) ? j.ads : []).slice(0, 30).map(function (a) { return { text: cleanAd(a.text), on: a.on !== false, from: String(a.from || '').slice(0, 10), to: String(a.to || '').slice(0, 10) }; }).filter(function (a) { return a.text; });
      adsState.mode = j.mode === 'ads' ? 'ads' : 'news';
      adsState.json = String(j.json || '').slice(0, 50000);
      adsState.edit = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/edit\/[\w./-]+$/.test(String(j.edit || '')) ? String(j.edit) : '';
    } catch (e) { /* ignore */ }
    sendJson(req, res, 200, { ok: true });
  });
}

function adsPage(msg) {
  var rows = adsState.ads.map(function (a, i) {
    return '<div class="ad' + (a.on ? '' : ' off') + '"><div class="t">' + esc(a.text) + '</div><div class="m">' + esc([a.from ? 'من ' + a.from : '', a.to ? 'لحد ' + a.to : '', a.on ? '' : 'متوقف'].filter(Boolean).join(' · ')) + '</div>' +
      '<form method="post" action="/remote/ads/act"><input type="hidden" name="i" value="' + i + '">' +
      '<button name="a" value="toggle">' + (a.on ? 'إيقاف' : 'تشغيل') + '</button>' + (i > 0 ? '<button name="a" value="up">لفوق</button>' : '') + '<button name="a" value="del" class="del">حذف</button></form></div>';
  }).join('');
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<link rel="icon" href="' + phoneIcon + '"><link rel="apple-touch-icon" href="' + phoneIcon + '"><title>Grinta IPTV الإعلانات</title><style>' +
    'body{margin:0;font-family:Tahoma,Arial,sans-serif;background:#0b0d14;color:#eef}.w{max-width:480px;margin:auto;padding:16px}h1{font-size:20px}h2{font-size:16px;color:#9fb3d9;margin:22px 0 8px}' +
    'a{color:#7cc4ff}.sw{display:flex;gap:8px}.sw button{flex:1;padding:14px;border-radius:12px;border:0;background:#1c2234;color:#fff;font-size:16px}.sw button.on{background:#2f80ed}' +
    'input,textarea{width:100%;box-sizing:border-box;padding:12px;border-radius:12px;border:1px solid #33415c;background:#141a2a;color:#fff;font-size:16px;margin:6px 0}' +
    '.row{display:flex;gap:8px}.row input{flex:1}.go{box-sizing:border-box;width:100%;padding:14px;border:0;border-radius:12px;background:#2f80ed;color:#fff;font-size:17px;margin-top:6px}' +
    '.ad{background:#151a28;border-radius:14px;padding:12px;margin:8px 0}.ad.off{opacity:.55}.ad .t{font-size:16px;line-height:1.6}.ad .m{font-size:12px;color:#8a97b4}' +
    '.ad form{display:flex;gap:6px;margin-top:8px}.ad button{flex:1;padding:9px;border:0;border-radius:10px;background:#232b40;color:#fff}.ad .del{background:#4a2030}' +
    'pre{white-space:pre-wrap;word-break:break-word;background:#141a2a;padding:12px;border-radius:12px;font-size:13px;direction:ltr;text-align:left;max-height:260px;overflow:auto}' +
    '.n{color:#9fb3d9;font-size:13px;line-height:1.8}.ok{color:#6fcf97}</style></head><body><div class="w">' + phoneLogo + '' +
    '<p><a href="/remote">← الريموت</a></p><h1>إعلانات الشريط اللي تحت</h1>' + (msg ? '<p class="ok">' + esc(msg) + '</p>' : '') +
    '<h2>الشريط بيعرض</h2><form method="post" action="/remote/ads/mode" class="sw"><button name="m" value="news" class="' + (adsState.mode === 'news' ? 'on' : '') + '">الأخبار</button><button name="m" value="ads" class="' + (adsState.mode === 'ads' ? 'on' : '') + '">الإعلانات</button></form>' +
    '<h2>إعلان جديد</h2><form method="post" action="/remote/ads/add"><textarea name="t" rows="2" maxlength="220" placeholder="اكتب الإعلان (كلام بس)" required></textarea>' +
    '<div class="row"><label style="flex:1;font-size:14px;color:#9aa4b8">يبدأ من (اختياري)<input name="from" type="date" style="width:100%;box-sizing:border-box"></label><label style="flex:1;font-size:14px;color:#9aa4b8">ينتهي في (اختياري)<input name="to" type="date" style="width:100%;box-sizing:border-box"></label></div><button class="go">ضيف الإعلان</button></form>' +
    '<h2>إعلاناتك (' + adsState.ads.length + ')</h2>' + (rows || '<p class="n">لسه مفيش إعلانات.</p>') +
    '<h2>عشان يوصل لكل اللي مشغّلين التطبيق</h2><p class="n">الإعلانات هنا بتظهر على التليفزيون بتاعك على طول. عشان توصل لكل الأجهزة: انسخ النص ده، وافتح ملف الإعلانات على GitHub، امسح القديم والزق الجديد، واضغط Commit changes. كل الأجهزة هتجيبه خلال نص ساعة تقريباً.</p>' +
    '<pre id="j" dir="ltr" style="text-align:left;unicode-bidi:plaintext">' + esc(adsState.json || '{ "ads": [] }') + '</pre><button class="go" id="cp">انسخ النص</button>' +
    (adsState.edit ? '<p><a class="go" style="display:block;text-align:center;text-decoration:none" href="' + esc(adsState.edit) + '" target="_blank" rel="noopener">افتح ملف الإعلانات على GitHub</a></p>' : '') +
    '<script>document.getElementById("cp").onclick=function(){var t=document.getElementById("j").textContent;if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(t).then(function(){alert("اتنسخ")},s);else s();function s(){var a=document.createElement("textarea");a.value=t;document.body.appendChild(a);a.select();document.execCommand("copy");a.remove();alert("اتنسخ")}}</script>' +
    '</div></body></html>';
}

function handleAdsPhone(req, res, parsed, send) {
  var p = parsed.pathname;
  if (!cookieToken(req)) { res.writeHead(303, { Location: '/remote' }); return res.end(); }
  if (req.method === 'GET' && p === '/remote/ads') return send(200, adsPage(parsed.query && parsed.query.ok ? 'اتحفظ وبعتّه للتليفزيون' : ''));
  if (req.method !== 'POST') { res.writeHead(404); return res.end(); }
  return readBody(req, function (f) {
    var ads = adsState.ads.slice(), mode = adsState.mode;
    var date = function (s) { s = String(s || ''); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; };
    if (p === '/remote/ads/mode') mode = f.m === 'ads' ? 'ads' : 'news';
    else if (p === '/remote/ads/add') { var t = cleanAd(f.t); if (t && ads.length < 30) ads.push({ text: t, on: true, from: date(f.from), to: date(f.to) }); }
    else if (p === '/remote/ads/act') {
      var i = Number(f.i);
      if (ads[i]) {
        if (f.a === 'toggle') ads[i].on = !ads[i].on;
        else if (f.a === 'del') ads.splice(i, 1);
        else if (f.a === 'up' && i > 0) { var x = ads.splice(i, 1)[0]; ads.splice(i - 1, 0, x); }
      }
    } else { res.writeHead(404); return res.end(); }
    adsState.ads = ads; adsState.mode = mode;
    pushRemote({ type: 'ads', ads: ads, mode: mode });
    res.writeHead(303, { Location: '/remote/ads?ok=1', 'Cache-Control': 'no-store' });
    res.end();
  });
}

var setupServer = http.createServer(function (req, res) {
  var parsed = urlLib.parse(req.url, true);
  var send = function (code, html) {
    res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
  };
  if (parsed.pathname.indexOf('/remote/ads') === 0) return handleAdsPhone(req, res, parsed, send);
  if (parsed.pathname === '/remote/keys') return handleKeysPhone(req, res, parsed, send);
  if (parsed.pathname === '/remote/diag') { if (!cookieToken(req)) { res.writeHead(303, { Location: '/remote' }); return res.end(); } return send(200, diagPage()); }
  if (parsed.pathname === '/diag.json') { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(JSON.stringify(diagState || {})); }
  if (parsed.pathname.indexOf('/remote') === 0) { if (handleRemote(req, res, parsed, send) !== false) return; }
  if (req.method === 'GET' && parsed.pathname === '/') return send(200, formPage('', String((parsed.query && parsed.query.pin) || '').replace(/\D/g, '').slice(0, 6)));
  if (req.method === 'POST' && parsed.pathname === '/submit') {
    return readBody(req, function (f) {
      var now = Date.now();
      if (now < state.lockedUntil) return send(429, formPage('محاولات كتير غلط. استنى 5 دقايق وجرب تاني.'));
      if (String(f.pin || '').trim() !== state.pin) {
        state.wrong++;
        if (state.wrong >= 5) { state.wrong = 0; state.lockedUntil = now + 5 * 60 * 1000; state.pin = newPin(); }
        return send(403, formPage('الرمز غلط. بص على شاشة التليفزيون واكتبه تاني.'));
      }
      var type = f.type === 'm3u' ? 'm3u' : 'xtream';
      var sub = { type: type, name: String(f.name || '').slice(0, 60) };
      if (type === 'xtream') {
        sub.server = String(f.server || '').trim().slice(0, 300);
        sub.username = String(f.username || '').trim().slice(0, 200);
        sub.password = String(f.password || '').trim().slice(0, 200);
        if (!sub.server || !sub.username || !sub.password) return send(400, formPage('اكتب السيرفر واسم المستخدم والباسورد.'));
      } else {
        sub.url = String(f.url || '').trim().slice(0, 1000);
        if (!isHttpUrl(sub.url)) return send(400, formPage('اكتب رابط M3U صحيح يبدأ بـ http.'));
      }
      state.pending = { sub: sub, at: now };
      state.wrong = 0;
      state.pin = newPin();
      return send(200, page('<h1 class="ok">تم الإرسال</h1><p class="note">بص على التليفزيون، هيظهر الاشتراك في الإعدادات خلال ثواني. تقدر تقفل الصفحة دي.</p>'));
    });
  }
  send(404, page('<p>الصفحة مش موجودة.</p>'));
});

/* Open connections are kept so that stepping down really frees the ports: closing a server
   alone leaves the app's kept-alive connections talking to the old copy. */
var stopped = false;
function track(server) {
  var socks = [];
  server.on('connection', function (sk) {
    socks.push(sk);
    sk.on('close', function () { var i = socks.indexOf(sk); if (i >= 0) socks.splice(i, 1); });
  });
  server._socks = socks;
}
function stopAll() {
  stopped = true;
  [proxyServer, setupServer].forEach(function (sv) {
    try { sv.close(); } catch (e) { /* ignore */ }
    (sv._socks || []).slice().forEach(function (sk) { try { sk.destroy(); } catch (e) { /* ignore */ } });
  });
  console.log('[sobhyiptv] ' + VERSION + ' stepped down for a newer copy');
}
track(proxyServer);
track(setupServer);

function pingPort(port, cb) {
  var done = false;
  var rq = http.get({ host: '127.0.0.1', port: port, path: '/ping', headers: { Origin: 'http://127.0.0.1:8081' } }, function (r) {
    var b = '';
    r.on('data', function (c) { b += c; });
    r.on('end', function () { if (done) return; done = true; try { cb(JSON.parse(b).version || ''); } catch (e) { cb(''); } });
  });
  rq.setTimeout(2000, function () { rq.abort(); });
  rq.on('error', function () { if (!done) { done = true; cb(''); } });
}

function listen(server, port, host, name) {
  var tries = 0;
  server.on('listening', function () { console.log('[sobhyiptv] ' + name + ' listening on ' + host + ':' + port); });
  function go() { server.listen(port, host); }
  server.on('error', function (e) {
    console.log('[sobhyiptv] ' + name + ' server error: ' + (e && e.code || e));
    // An older copy from an earlier launch may still hold the port: ask it to step down, then retry.
    if (stopped) return;
    if (e && e.code === 'EADDRINUSE' && tries === 0) {
      // The same version already runs: leave it be and stay quiet, so there is only one copy.
      tries++;
      pingPort(8085, function (v) {
        if (v === VERSION && name === 'proxy') { console.log('[sobhyiptv] same version already running'); stopAll(); return; }
        if (v === VERSION && name === 'setup') { stopAll(); return; }
        http.get({ host: '127.0.0.1', port: 8085, path: '/shutdown?from=' + VERSION, headers: { Origin: 'http://127.0.0.1:8081' } }, function (r) { r.resume(); }).on('error', function () {});
        setTimeout(go, 1500);
      });
    } else if (e && e.code === 'EADDRINUSE' && tries++ < 6) {
      http.get({ host: '127.0.0.1', port: PROXY_PORT, path: '/shutdown?from=' + VERSION, headers: { Origin: 'http://127.0.0.1:8081' } }, function (r) { r.resume(); })
        .on('error', function () {});
      setTimeout(go, 1500);
    } else if (e && e.code === 'EADDRINUSE' && port < 8090) {
      // An old copy that doesn't know /shutdown keeps the port: use the spare one (the app asks both).
      port += 10; tries = 0;
      if (name === 'proxy') PROXY_PORT = port; else SETUP_PORT = port;
      setTimeout(go, 300);
    }
  });
  go();
}

function startSelf() {
  // Ask copies on the spare ports to step down too (only older ones will).
  [8085, 8095].forEach(function (p) {
    http.get({ host: '127.0.0.1', port: p, path: '/shutdown?from=' + VERSION, headers: { Origin: 'http://127.0.0.1:8081' } }, function (r) { r.resume(); }).on('error', function () {});
  });
  setTimeout(function () {
    listen(proxyServer, PROXY_PORT, '127.0.0.1', 'proxy');
    listen(setupServer, SETUP_PORT, '0.0.0.0', 'setup');
  }, 600);
  // Read the logo list early, in the background, so the first channel list gets its logos at once.
  setTimeout(function () { if (!stopped) loadLogoDb(function () {}); }, 15000);
}

/* Self-update. TizenBrew starts the service file of the module as it was added, which can be an
   old commit. So look up the newest commit on GitHub; if its service is newer, run that code
   instead of this one. If GitHub can't be reached in a few seconds, this copy starts. */
function getText(url, cb) {
  var done = false;
  function finish(e, t) { if (!done) { done = true; cb(e, t); } }
  try {
    var o = urlLib.parse(url);
    o.headers = { 'User-Agent': 'Grinta IPTV-service', Accept: 'application/vnd.github+json' };
    var rq = https.get(o, function (r) {
      if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location) { r.resume(); return getText(urlLib.resolve(url, r.headers.location), finish); }
      if (r.statusCode !== 200) { r.resume(); return finish(new Error('HTTP ' + r.statusCode)); }
      var b = [];
      r.on('data', function (c) { b.push(c); });
      r.on('end', function () { finish(null, Buffer.concat(b).toString('utf8')); });
    });
    rq.setTimeout(5000, function () { rq.abort(); finish(new Error('timeout')); });
    rq.on('error', function (e) { finish(e); });
  } catch (e) { finish(e); }
}
function selfUpdate(next) {
  var gave = false;
  var giveUp = setTimeout(function () { gave = true; next(); }, 9000);
  function stay() { if (!gave) { gave = true; clearTimeout(giveUp); next(); } }
  getText('https://api.github.com/repos/' + REPO + '/commits/main', function (e, t) {
    var sha = '';
    try { sha = JSON.parse(t).sha || ''; } catch (x) { /* ignore */ }
    if (e || !/^[0-9a-f]{40}$/.test(sha)) return stay();
    getText('https://cdn.jsdelivr.net/gh/' + REPO.toLowerCase() + '@' + sha.slice(0, 7) + '/service/service.js', function (e2, code) {
      var m = !e2 && /var VERSION = '([\d.]+)'/.exec(code || '');
      if (!m || !newerVersion(m[1], VERSION) || gave) return stay();
      gave = true; clearTimeout(giveUp);
      console.log('[sobhyiptv] ' + VERSION + ' runs the newer service ' + m[1]);
      try { new Function('require', 'module', '__sobhyChild', code)(require, typeof module !== 'undefined' ? module : { exports: {} }, true); }
      catch (x) { console.log('[sobhyiptv] newer service failed: ' + (x && x.message)); startSelf(); }
    });
  });
}

if (IS_CHILD) startSelf();
else selfUpdate(startSelf);

module.exports = { version: VERSION };
