/*
 * SobhyIPTV background service for TizenBrew.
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

var VERSION = '2.9.0';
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
    '<title>SobhyIPTV - إعداد الاشتراك</title><style>' +
    'body{font-family:Tahoma,Arial,sans-serif;background:#0d1321;color:#eef;margin:0;padding:18px}' +
    'h1{font-size:22px}label{display:block;margin:14px 0 6px;color:#9fb3d9}' +
    'input,select{width:100%;box-sizing:border-box;padding:12px;font-size:17px;border-radius:10px;border:1px solid #33415c;background:#18223a;color:#fff;direction:ltr}' +
    'button{margin-top:20px;width:100%;padding:14px;font-size:18px;border:0;border-radius:10px;background:#2f80ed;color:#fff}' +
    '.box{max-width:520px;margin:auto}.note{color:#9fb3d9;font-size:14px;line-height:1.7}.ok{color:#6fcf97}.err{color:#eb5757}' +
    '</style></head><body><div class="box">' + body + '</div></body></html>';
}

function formPage(msg, pin) {
  return page(
    '<h1>SobhyIPTV: بيانات الاشتراك</h1>' +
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
    '<title>SobhyIPTV ريموت</title><style>' +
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
    '</style></head><body><div class="w"><h1>ريموت SobhyIPTV</h1>' +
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
  return page('<h1>ريموت SobhyIPTV</h1>' + (msg ? '<p class="err">' + esc(msg) + '</p>' : '') +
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
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SobhyIPTV فحص</title><style>' +
    'body{margin:0;font-family:Tahoma,Arial,sans-serif;background:#0b0d14;color:#eef}.w0{max-width:520px;margin:auto;padding:16px}a{color:#7cc4ff}h2{font-size:15px;color:#9fb3d9;margin:18px 0 6px}' +
    '.r{background:#151a28;border-radius:12px;padding:10px 12px;margin:6px 0}.r.ok b{color:#6fcf97}.r.bad b{color:#ff7b7b}.w{font-size:13px;color:#a8b3cc;margin-top:4px;direction:auto}.n{color:#9fb3d9}</style></head><body><div class="w0">' +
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
    '<title>SobhyIPTV الإعلانات</title><style>' +
    'body{margin:0;font-family:Tahoma,Arial,sans-serif;background:#0b0d14;color:#eef}.w{max-width:480px;margin:auto;padding:16px}h1{font-size:20px}h2{font-size:16px;color:#9fb3d9;margin:22px 0 8px}' +
    'a{color:#7cc4ff}.sw{display:flex;gap:8px}.sw button{flex:1;padding:14px;border-radius:12px;border:0;background:#1c2234;color:#fff;font-size:16px}.sw button.on{background:#2f80ed}' +
    'input,textarea{width:100%;box-sizing:border-box;padding:12px;border-radius:12px;border:1px solid #33415c;background:#141a2a;color:#fff;font-size:16px;margin:6px 0}' +
    '.row{display:flex;gap:8px}.row input{flex:1}.go{box-sizing:border-box;width:100%;padding:14px;border:0;border-radius:12px;background:#2f80ed;color:#fff;font-size:17px;margin-top:6px}' +
    '.ad{background:#151a28;border-radius:14px;padding:12px;margin:8px 0}.ad.off{opacity:.55}.ad .t{font-size:16px;line-height:1.6}.ad .m{font-size:12px;color:#8a97b4}' +
    '.ad form{display:flex;gap:6px;margin-top:8px}.ad button{flex:1;padding:9px;border:0;border-radius:10px;background:#232b40;color:#fff}.ad .del{background:#4a2030}' +
    'pre{white-space:pre-wrap;word-break:break-word;background:#141a2a;padding:12px;border-radius:12px;font-size:13px;direction:ltr;text-align:left;max-height:260px;overflow:auto}' +
    '.n{color:#9fb3d9;font-size:13px;line-height:1.8}.ok{color:#6fcf97}</style></head><body><div class="w">' +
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
    o.headers = { 'User-Agent': 'SobhyIPTV-service', Accept: 'application/vnd.github+json' };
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
