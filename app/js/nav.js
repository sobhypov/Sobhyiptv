/* Remote-control navigation: arrows move focus to the nearest item on screen. */
var KEY = {
  LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13, BACK: 10009, ESC: 27, BACKSPACE: 8,
  PLAYPAUSE: 10252, PLAY: 415, PAUSE: 19, STOP: 413, FF: 417, RW: 412,
  CHUP: 427, CHDOWN: 428, PGUP: 33, PGDOWN: 34,
  RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406,
  IME_DONE: 65376, IME_CANCEL: 65385, EXIT: 10182, INFO: 457, PRECH: 10190, TOOLS: 10135
};

var Nav = (function () {
  var current = null;
  var api = {};

  function visible(el) {
    if (!el || !el.isConnected) return false;
    if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  api.root = function () {
    var modal = document.getElementById('modal');
    if (!modal.classList.contains('hidden')) return modal;
    var det = document.getElementById('details');
    if (det && !det.classList.contains('hidden')) return det;
    return document.getElementById('app');
  };

  api.items = function () {
    return U.$$('.focusable', api.root()).filter(visible);
  };

  api.current = function () { return current; };

  api.focus = function (el) {
    if (!el) return;
    if (current && current !== el) {
      current.classList.remove('focused');
      if (current._vlist) current._vlist.draw();
    }
    current = el;
    el.classList.add('focused');
    if (el._vlist) el._vlist.draw();
    for (var p = el.parentNode; p && p !== document; p = p.parentNode) {
      if (p._hscrollTo) p._hscrollTo(el);
      if (p._scrollTo) p._scrollTo(el);
    }
    document.documentElement.classList.toggle('nav-open', el.classList.contains('nav-item'));
    if (el._onFocus) el._onFocus();
  };

  api.ensure = function () {
    if (current && visible(current) && api.root().contains(current)) return;
    var items = api.items();
    var pref = U.$('[data-autofocus].focusable', api.root());
    api.focus(pref && visible(pref) ? pref : items[0]);
  };

  function scrollBox(el) {
    for (var p = el.parentNode; p && p !== document; p = p.parentNode) if (p._scrollTo) return p;
    return null;
  }
  var rtl = document.documentElement.dir === 'rtl' || document.documentElement.getAttribute('dir') === 'rtl' || true;

  /* Picks the next item in a direction: first the nearest row (or column) that way, then, inside
     it, the item that lines up best. Items in the same scrolling area come before items outside
     it, so Up walks through every row of a page before it jumps to the menu. */
  function pick(dir, items, a, pool) {
    var vert = dir === 'up' || dir === 'down';
    var c = [];
    pool.forEach(function (el) {
      if (el === current) return;
      var b = el.getBoundingClientRect();
      var gap;
      if (dir === 'left') { if (b.right > a.left + 4 || b.left >= a.left - 2) return; gap = a.left - b.right; }
      else if (dir === 'right') { if (b.left < a.right - 4 || b.right <= a.right + 2) return; gap = b.left - a.right; }
      else if (dir === 'up') { if (b.bottom > a.top + 4 || b.top >= a.top - 2) return; gap = a.top - b.bottom; }
      else { if (b.top < a.bottom - 4 || b.bottom <= a.bottom + 2) return; gap = b.top - a.bottom; }
      var overlap = vert ? Math.min(a.right, b.right) - Math.max(a.left, b.left) : Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      var off = vert ? Math.abs((a.left + a.right) / 2 - (b.left + b.right) / 2) : Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2);
      c.push({ el: el, b: b, gap: Math.max(0, gap), overlap: overlap, off: off });
    });
    if (!c.length) return null;
    // Sideways: stay on the same line when anything on it lies that way.
    if (!vert) {
      var line = c.filter(function (x) { return x.overlap > Math.min(a.height, x.b.height) * 0.3; });
      if (line.length) c = line;
      c.sort(function (x, y) { return (x.gap + x.off * 0.5) - (y.gap + y.off * 0.5); });
      return c[0].el;
    }
    // Up/Down: the nearest row first.
    var minGap = Math.min.apply(null, c.map(function (x) { return x.gap; }));
    var row = c.filter(function (x) { return x.gap <= minGap + 24; });
    var aligned = row.filter(function (x) { return x.overlap > 0; });
    if (aligned.length) {
      aligned.sort(function (x, y) {
        // A wide item above several small ones: start from the right (Arabic reading start).
        var xs = x.b.width < a.width * 0.8, ys = y.b.width < a.width * 0.8;
        if (xs && ys) return rtl ? y.b.right - x.b.right : x.b.left - y.b.left;
        return y.overlap - x.overlap || x.off - y.off;
      });
      return aligned[0].el;
    }
    row.sort(function (x, y) { return x.off - y.off; });
    // Nothing lines up in the nearest row: take the best-lined-up item a little further, if any is close.
    var further = c.filter(function (x) { return x.overlap > 0 && x.gap <= minGap + 140; });
    if (further.length && row[0].off > a.width) { further.sort(function (x, y) { return x.gap - y.gap; }); return further[0].el; }
    return row[0].el;
  }

  api.move = function (dir) {
    var items = api.items();
    if (!current || items.indexOf(current) < 0) { api.ensure(); return true; }
    if(current._vlist && dir==='down' && current._vlist.index===current._vlist.items.length-1){
      var player=U.$('#dev-floating-player:not(.dev-hidden) .dev-mini-open');
      if(player){api.focus(player);return true;}
    }
    if(current.classList.contains('dev-mini-open') && dir==='up'){
      var list=U.$('.devotional-page .vlist');
      if(list){api.focus(list);return true;}
    }
    var a = current.getBoundingClientRect();
    var best = null;
    // Vertical navigation inside the audio library stays in that page.
    var page=current.closest ? current.closest('.devotional-page') : null;
    if(page && (dir==='up'||dir==='down'))items=items.filter(function(el){return page.contains(el);});
    var box = scrollBox(current);
    if (box && (dir === 'up' || dir === 'down')) {
      best = pick(dir, items, a, items.filter(function (el) { return box.contains(el); }));
    }
    if (!best) best = pick(dir, items, a, items);
    if (best) { api.focus(best); return true; }
    return false;
  };

  api.dirOf = function (code) {
    return code === KEY.LEFT ? 'left' : code === KEY.RIGHT ? 'right' : code === KEY.UP ? 'up' : code === KEY.DOWN ? 'down' : null;
  };

  /* Handles a key for the normal (non-player) UI. Returns true when used. */
  api.handle = function (e) {
    var code = e.keyCode;
    var ae = document.activeElement;
    // Typing in a text box: let the TV keyboard work, leave on Done/Cancel/Up/Down.
    if (ae && ae.tagName === 'INPUT') {
      if (code === KEY.IME_DONE || code === KEY.IME_CANCEL || code === KEY.ENTER || code === KEY.UP || code === KEY.DOWN || code === KEY.BACK || code === KEY.ESC) {
        ae.blur();
        if (ae._onDone) ae._onDone();
        if (code === KEY.UP || code === KEY.DOWN) api.move(code === KEY.UP ? 'up' : 'down');
        return true;
      }
      return false;
    }
    var dir = api.dirOf(code);
    if (dir) {
      if (current && current._vlist && (dir === 'up' || dir === 'down')) {
        if(!current._vlist.items.length)return true;
        if (current._vlist.move(dir === 'up' ? -1 : 1)) return true;
      }
      if (current && current._vlist && current._vlist.horizontal && (dir === 'left' || dir === 'right')) {
        if (current._vlist.horizontal(dir)) return true;
      }
      api.move(dir);
      return true;
    }
    if ((code === KEY.CHUP || code === KEY.CHDOWN || code === KEY.PGUP || code === KEY.PGDOWN) && current && current._vlist) {
      current._vlist.page(code === KEY.CHUP || code === KEY.PGUP ? -1 : 1);
      return true;
    }
    if (code === KEY.ENTER) {
      if (!current) { api.ensure(); return true; }
      if (current._vlist) { current._vlist.select(); return true; }
      var input = current.querySelector ? current.querySelector('input') : null;
      if (input) { input.focus(); return true; }
      if (current._onSelect) current._onSelect();
      else current.click();
      return true;
    }
    return false;
  };

  /* Make an element focusable and run fn on OK. */
  api.make = function (el, onSelect, onFocus) {
    el.classList.add('focusable');
    if (onSelect) el._onSelect = onSelect;
    if (onFocus) el._onFocus = onFocus;
    return el;
  };

  /* A container that scrolls so the focused child stays in view. */
  api.scroller = function (outer, inner) {
    outer.setAttribute('data-scroll', '1');
    var offset = 0;
    outer._scrollTo = function (el) {
      var o = outer.getBoundingClientRect();
      var r = el.getBoundingClientRect();
      var margin = 90;
      var top = r.top - inner.getBoundingClientRect().top; // its place in the content
      if (top + r.height + margin <= outer.clientHeight) offset = 0; // near the start: show the start fully
      else if (r.bottom > o.bottom - margin) offset += r.bottom - (o.bottom - margin);
      else if (r.top < o.top + margin) offset -= (o.top + margin) - r.top;
      var maxOff = Math.max(0, inner.scrollHeight - outer.clientHeight + 40);
      offset = Math.max(0, Math.min(offset, maxOff));
      inner.style.transform = 'translateY(' + (-offset) + 'px)';
    };
  };

  return api;
})();
