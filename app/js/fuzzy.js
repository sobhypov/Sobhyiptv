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
if (typeof module !== 'undefined' && module.exports) module.exports = Fuzzy;
