/*
 * Virtual list: shows only the rows that fit, so lists with thousands of channels stay fast.
 * The list is one focus target; Up/Down move inside it and leave at the ends.
 */
function VList(el, opts) {
  this.el = el;
  this.opts = opts || {};
  this.rowH = this.opts.rowH || 74;
  this.items = [];
  this.index = 0;
  el.classList.add('vlist', 'focusable');
  el._vlist = this;
  if(this.opts.clickable)el.addEventListener('click',function(e){
    var row=e.target.closest('[data-vindex]');
    if(!row||!el.contains(row))return;
    self.index=Number(row.dataset.vindex);
    Nav.focus(el);self.draw();self._notify();self.select();
  });
  var self = this;
  this._notify = U.debounce(function () {
    if (self.opts.onFocusItem && self.items[self.index]) self.opts.onFocusItem(self.items[self.index], self.index);
  }, this.opts.focusDelay == null ? 220 : this.opts.focusDelay);
}

VList.prototype.setItems = function (items, index) {
  this.items = items || [];
  this.index = Math.max(0, Math.min(index || 0, this.items.length - 1));
  this.draw();
  this._notify();
};

VList.prototype.current = function () { return this.items[this.index]; };

VList.prototype.draw = function () {
  var el = this.el;
  var focused = el.classList.contains('focused');
  if (!this.items.length) {
    el.innerHTML = '<div class="vempty">' + U.esc(this.opts.empty || 'مفيش عناصر') + '</div>';
    return;
  }
  var h = el.clientHeight - 40;
  var n = Math.max(1, Math.floor(h / this.rowH));
  var start = Math.max(0, Math.min(this.index - Math.floor(n / 2), this.items.length - n));
  var end = Math.min(this.items.length, start + n);
  var html = '';
  for (var i = start; i < end; i++) {
    html += '<div data-vindex="'+i+'" class="vrow' + (i === this.index ? ' sel' : '') + '" style="height:' + (this.rowH - 6) + 'px;margin-bottom:6px">' +
      this.opts.render(this.items[i], i) + '</div>';
  }
  html += '<div class="vcount">' + (this.index + 1) + ' / ' + this.items.length + '</div>';
  el.innerHTML = html;
  el.setAttribute('aria-selected', focused ? 'true' : 'false');
};

VList.prototype.move = function (d) {
  if (!this.items.length) return false;
  var ni = this.index + d;
  if (ni < 0 || ni >= this.items.length) return false;
  this.index = ni;
  this.draw();
  this._notify();
  return true;
};

VList.prototype.page = function (d) {
  if (!this.items.length) return;
  var n = Math.max(1, Math.floor((this.el.clientHeight - 40) / this.rowH));
  this.index = Math.max(0, Math.min(this.items.length - 1, this.index + d * n));
  this.draw();
  this._notify();
};

VList.prototype.select = function () {
  var it = this.items[this.index];
  if (it && this.opts.onSelect) this.opts.onSelect(it, this.index);
};
