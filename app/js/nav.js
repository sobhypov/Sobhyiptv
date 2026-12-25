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

  api.move = function (dir) {
    var items = api.items();
    if (!current || items.indexOf(current) < 0) { api.ensure(); return true; }
    var a = current.getBoundingClientRect();
    var ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    var best = null, bestScore = Infinity;
    items.forEach(function (el) {
      if (el === current) return;
      var b = el.getBoundingClientRect();
      var bx = b.left + b.width / 2, by = b.top + b.height / 2;
      var primary, secondary;
      if (dir === 'left') { if (b.right > a.left + 4) return; primary = a.left - b.right; secondary = Math.abs(ay - by); }
      else if (dir === 'right') { if (b.left < a.right - 4) return; primary = b.left - a.right; secondary = Math.abs(ay - by); }
      else if (dir === 'up') { if (b.bottom > a.top + 4) return; primary = a.top - b.bottom; secondary = Math.abs(ax - bx); }
      else { if (b.top < a.bottom - 4) return; primary = b.top - a.bottom; secondary = Math.abs(ax - bx); }
      var score = Math.max(0, primary) + secondary * 2.2;
      if (score < bestScore) { bestScore = score; best = el; }
    });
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
      if (r.bottom > o.bottom - margin) offset += r.bottom - (o.bottom - margin);
      else if (r.top < o.top + margin) offset -= (o.top + margin) - r.top;
      var maxOff = Math.max(0, inner.scrollHeight - outer.clientHeight + 40);
      offset = Math.max(0, Math.min(offset, maxOff));
      inner.style.transform = 'translateY(' + (-offset) + 'px)';
    };
  };

  return api;
})();
