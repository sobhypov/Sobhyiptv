/* Rows of cards (rails), card templates, and a poster grid for big lists. */
var Cards = (function () {
  function poster(it, extra) {
    var img = it.logo ? '<img src="' + U.esc(it.logo) + '" onerror="this.parentNode.classList.add(\'noimg\');this.remove()" alt="">' : '';
    return '<div class="cimg' + (img ? '' : ' noimg') + '">' + img + '<span class="cph">' + U.esc(Ratings.clean(it.name).title || it.name) + '</span></div>' +
      (it.isNew ? '<span class="cbadge">جديد</span>' : '') +
      '<div class="cinfo"><div class="ctitle">' + U.esc(Ratings.clean(it.name).title || it.name) + '</div>' +
      '<div class="cmeta">' + (extra || '') + '</div></div><span class="cshine"></span>';
  }

  function media(it) {
    var r = it.rating && Number(it.rating) > 0 ? '★ ' + Number(it.rating).toFixed(1) : '';
    return poster(it, '<span class="cr">' + U.esc(r) + '</span>');
  }

  function channel(ch) {
    return '<div class="clogo">' + (ch.logo ? '<img src="' + U.esc(ch.logo) + '" onerror="this.remove()" alt="">' : '') + '<span>' + U.esc((ch.name || '').slice(0, 2)) + '</span></div>' +
      '<div class="cinfo"><div class="ctitle">' + U.esc(ch.name) + '</div><div class="cmeta">' + U.esc(ch.group || (ch.num ? 'قناة ' + ch.num : '')) + '</div></div><span class="cshine"></span>';
  }

  function match(m) {
    var mid = m.state === 'pre' ? '<b class="mc-time">' + U.esc(U.time(m.date)) + '</b>' : '<b class="mc-score">' + U.esc(m.away.score) + ' - ' + U.esc(m.home.score) + '</b>';
    return '<div class="mc-league">' + U.esc(m.leagueName) + '</div>' +
      '<div class="mc-row"><span class="mc-team">' + U.logo(m.home.logo, m.home.name, 'mc-lg') + '<span>' + U.esc(m.home.name) + '</span></span>' + mid +
      '<span class="mc-team away">' + U.logo(m.away.logo, m.away.name, 'mc-lg') + '<span>' + U.esc(m.away.name) + '</span></span></div>' +
      '<div class="mc-st' + (m.state === 'in' ? ' live' : '') + '">' + U.esc(m.state === 'pre' ? 'لسه مبدأتش' : Matches.statusText(m)) + '</div><span class="cshine"></span>';
  }

  function news(n) {
    return '<div class="nc-src">' + U.esc(n.source) + ' · ' + U.esc(News.ago(n.date)) + '</div><div class="nc-title">' + U.esc(n.title) + '</div><span class="cshine"></span>';
  }

  /* Home strip: prayer times, weather, gold and dollar. */
  function daily(d) {
    var x = d.data;
    if (d.kind === 'prayer') {
      if (!x.prayer) return dailyEmpty('mosque', 'مواقيت الصلاة', 'هتظهر أول ما النت يوصل');
      var n = x.next;
      return '<div class="dl-top">' + ICONS.icon('mosque') + '<span>الصلاة الجاية · ' + U.esc(x.city) + '</span></div>' +
        '<div class="dl-big">' + U.esc(n.name) + ' <b>' + U.esc(U.time(n.at)) + '</b></div><div class="dl-sub">' + U.esc(Daily.countdown(n.at)) + '</div>' +
        '<div class="dl-pr">' + x.prayer.times.filter(function (t) { return t.id !== 'Sunrise'; }).map(function (t) {
          return '<span class="' + (t.id === n.id ? 'on' : '') + '"><em>' + U.esc(t.name) + '</em>' + U.esc(U.time(hm(t.hm))) + '</span>';
        }).join('') + '</div><span class="cshine"></span>';
    }
    if (d.kind === 'weather') {
      var w = x.weather;
      if (!w) return dailyEmpty('cloud', 'الطقس', 'هيظهر أول ما النت يوصل');
      return '<div class="dl-top">' + ICONS.icon('sun') + '<span>الطقس · ' + U.esc(x.city) + '</span></div>' +
        '<div class="dl-wx"><span class="dl-wic">' + ICONS.icon(w.icon) + '</span><b>' + w.temp + '°</b></div>' +
        '<div class="dl-sub">' + U.esc(w.text) + (w.max != null ? ' · العظمى ' + w.max + '° · الصغرى ' + w.min + '°' : '') + '</div><span class="cshine"></span>';
    }
    var p = x.prices || {};
    if (d.kind === 'gold') {
      if (!p.g21) return dailyEmpty('coin', 'الدهب', 'هيظهر أول ما النت يوصل');
      return '<div class="dl-top">' + ICONS.icon('coin') + '<span>دهب عيار 21 · للجرام</span></div>' +
        '<div class="dl-big"><b>' + Daily.money(p.g21) + '</b> <small>ج.م</small>' + arrow(p.g21, p.g21Prev) + '</div>' +
        '<div class="dl-sub">عيار 24: ' + Daily.money(p.g24) + ' · عيار 18: ' + Daily.money(p.g18) + '</div><div class="dl-note">سعر عالمي تقريبي من غير مصنعية</div><span class="cshine"></span>';
    }
    if (!p.usd) return dailyEmpty('cash', 'الدولار', 'هيظهر أول ما النت يوصل');
    return '<div class="dl-top">' + ICONS.icon('cash') + '<span>الدولار الأمريكي</span></div>' +
      '<div class="dl-big"><b>' + p.usd.toFixed(2) + '</b> <small>ج.م</small>' + arrow(p.usd, p.usdPrev) + '</div>' +
      '<div class="dl-sub">أونصة الدهب: $' + Daily.money(p.ounce) + '</div><div class="dl-note">بيتحدّث كل نص ساعة</div><span class="cshine"></span>';
  }
  function hm(s) { var a = String(s).split(':'); var d = new Date(); d.setHours(Number(a[0]), Number(a[1]), 0, 0); return d; }
  function arrow(v, prev) { if (!prev || !v || prev === v) return ''; return v > prev ? '<i class="dl-up">▲</i>' : '<i class="dl-down">▼</i>'; }
  function dailyEmpty(ic, title, sub) { return '<div class="dl-top">' + ICONS.icon(ic) + '<span>' + title + '</span></div><div class="dl-sub" style="margin-top:30px">' + sub + '</div>'; }

  /* "On now" on a favourite channel: logo, the programme on air and how far it has gone. */
  function onnow(o) {
    var e = o.now, pct = e ? Math.max(0, Math.min(100, (Date.now() - e.start) / (e.end - e.start) * 100)) : 0;
    return '<div class="on-head">' + U.logo(o.ch.logo, o.ch.name, 'on-lg') + '<span class="on-ch">' + U.esc(o.ch.name) + '</span></div>' +
      '<div class="on-title">' + U.esc(e ? e.title : 'مفيش دليل برامج للقناة دي') + '</div>' +
      (e ? '<div class="on-bar"><i style="width:' + pct.toFixed(0) + '%"></i></div><div class="on-next">' + U.esc(U.time(e.start) + ' - ' + U.time(e.end)) + (o.next ? ' · بعده: ' + U.esc(o.next.title) : '') + '</div>' : '') +
      '<span class="cshine"></span>';
  }

  function shortcut(s) {
    return '<div class="sc-ic">' + ICONS.icon(s.ic) + '</div><div class="sc-name">' + U.esc(s.name) + '</div><div class="sc-sub">' + U.esc(s.sub || '') + '</div><span class="cshine"></span>';
  }

  return { media: media, channel: channel, match: match, news: news, shortcut: shortcut, daily: daily, onnow: onnow };
})();

/*
 * Rails: vertical list of horizontal rows. Each card is a focusable element; scrolling follows focus
 * with transforms (no layout work), so movement stays smooth.
 */
function Rails(container, opts) {
  if (opts && opts.inline) { this.inner = container; return; }
  this.outer = h('<div class="rails"><div class="rails-inner"></div></div>');
  container.appendChild(this.outer);
  this.inner = U.$('.rails-inner', this.outer);
  Nav.scroller(this.outer, this.inner);
}

Rails.prototype.add = function (r) {
  if (!r.items || !r.items.length) return null;
  var row = h('<div class="rail rail-' + r.kind + '"><div class="rail-h">' + U.esc(r.title) + (r.note ? '<span class="rail-note">' + U.esc(r.note) + '</span>' : '') + '</div>' +
    '<div class="rail-view"><div class="rail-track"></div></div></div>');
  var view = U.$('.rail-view', row), track = U.$('.rail-track', row);
  Rails.hscroll(view, track);
  r.items.slice(0, r.max || 20).forEach(function (it, i) {
    var c = h('<div class="card card-' + r.kind + '" style="--i:' + i + '"></div>');
    c.innerHTML = r.render(it);
    Nav.make(c, function () { if (r.onSelect) r.onSelect(it, i, c); }, function () { if (r.onFocus) r.onFocus(it, i, c); });
    c._item = it;
    track.appendChild(c);
  });
  this.inner.appendChild(row);
  return row;
};

/* Horizontal follow-focus scroll for one row (right-to-left). */
Rails.hscroll = function (view, track) {
  var offset = 0;
  view._hscrollTo = function (el) {
    var o = view.getBoundingClientRect();
    var r = el.getBoundingClientRect();
    var margin = 90;
    if (r.left < o.left + margin) offset += (o.left + margin) - r.left;
    else if (r.right > o.right - margin) offset -= r.right - (o.right - margin);
    var maxOff = Math.max(0, track.scrollWidth - view.clientWidth + 60);
    offset = Math.max(0, Math.min(offset, maxOff));
    track.style.transform = 'translateX(' + offset + 'px)';
  };
};

/*
 * Poster grid for long lists (movies, series). One focus target; only visible rows exist in the page.
 * Right-to-left: Left moves to the next item, Right to the previous; Right on the first column leaves.
 */
function VGrid(el, opts) {
  this.el = el;
  this.opts = opts;
  this.items = [];
  this.index = 0;
  this.cols = opts.cols || 6;
  this.rowH = opts.rowH || 330;
  el.classList.add('vgrid', 'focusable', 'no-scale');
  el._vlist = this;
  var self = this;
  this._notify = U.debounce(function () { var it = self.items[self.index]; if (it && opts.onFocusItem) opts.onFocusItem(it, self.index); }, 300);
}

VGrid.prototype.setItems = function (items, index) {
  this.items = items || [];
  this.index = Math.max(0, Math.min(index || 0, this.items.length - 1));
  this.draw();
  this._notify();
};

VGrid.prototype.current = function () { return this.items[this.index]; };

VGrid.prototype.draw = function () {
  var el = this.el;
  if (!this.items.length) { el.innerHTML = '<div class="vempty">' + U.esc(this.opts.empty || 'مفيش عناصر') + '</div>'; return; }
  var rows = Math.max(1, Math.floor((el.clientHeight - 20) / this.rowH));
  var totalRows = Math.ceil(this.items.length / this.cols);
  var curRow = Math.floor(this.index / this.cols);
  var startRow = Math.max(0, Math.min(curRow - Math.floor((rows - 1) / 2), totalRows - rows));
  var html = '<div class="vg-grid" style="grid-template-columns:repeat(' + this.cols + ',1fr)">';
  var focused = el.classList.contains('focused');
  for (var i = startRow * this.cols; i < Math.min(this.items.length, (startRow + rows) * this.cols); i++) {
    html += '<div class="card card-media' + (i === this.index && focused ? ' focused-card' : '') + (i === this.index ? ' sel' : '') + '">' + this.opts.render(this.items[i]) + '</div>';
  }
  html += '</div><div class="vcount">' + (this.index + 1) + ' / ' + this.items.length + '</div>';
  el.innerHTML = html;
};

VGrid.prototype.moveTo = function (ni) {
  if (ni < 0 || ni >= this.items.length) return false;
  this.index = ni; this.draw(); this._notify(); return true;
};

/* Up/Down from Nav (d = -1 / +1 rows). */
VGrid.prototype.move = function (d) { return this.moveTo(this.index + d * this.cols); };
VGrid.prototype.page = function (d) { this.moveTo(Math.max(0, Math.min(this.items.length - 1, this.index + d * this.cols * 2))); };
VGrid.prototype.horizontal = function (dir) {
  var col = this.index % this.cols;
  if (dir === 'left') { if (col === this.cols - 1) return false; return this.moveTo(this.index + 1); }
  if (col === 0) return false;
  return this.moveTo(this.index - 1);
};
VGrid.prototype.select = function () { var it = this.items[this.index]; if (it && this.opts.onSelect) this.opts.onSelect(it, this.index); };
