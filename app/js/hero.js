/*
 * Hero slideshow with cross-fading images and a slow zoom ("Ken Burns").
 * Motion uses only opacity and transform so it stays smooth on a TV.
 * opts.stage = true puts the images on the full-screen stage behind the app (Cinema theme).
 */
function Hero(container, opts) {
  this.opts = opts || {};
  this.slides = [];
  this.index = 0;
  this.timer = null;
  this.layer = 0;
  var self = this;
  var el = h('<section class="hero hero-' + (this.opts.variant || 'full') + '">' +
    (this.opts.stage ? '' : '<div class="hero-media"><div class="hm-layer"></div><div class="hm-layer"></div><div class="hm-scrim"></div></div>') +
    '<div class="hero-body"><div class="hero-content"></div>' +
    '<div class="hero-actions"></div><div class="hero-dots"></div></div></section>');
  container.appendChild(el);
  this.el = el;
  this.content = U.$('.hero-content', el);
  this.dots = U.$('.hero-dots', el);
  this.layers = this.opts.stage ? U.$$('#stage .st-layer') : U.$$('.hm-layer', el);
  var acts = U.$('.hero-actions', el);
  this.btn1 = h('<div class="hbtn primary" data-autofocus><span class="hb-ic">' + ICONS.icon('play') + '</span><span class="hb-t"></span></div>');
  this.btn2 = h('<div class="hbtn"><span class="hb-t"></span></div>');
  this.btnNext = h('<div class="hbtn round" title="التالي">' + ICONS.icon('next') + '</div>');
  Nav.make(this.btn1, function () { var s = self.slides[self.index]; if (s && s.primary) s.primary.fn(); });
  Nav.make(this.btn2, function () { var s = self.slides[self.index]; if (s && s.secondary) s.secondary.fn(); });
  Nav.make(this.btnNext, function () { self.go(self.index + 1, true); });
  acts.appendChild(this.btn1); acts.appendChild(this.btn2); acts.appendChild(this.btnNext);
  if (this.opts.stage) document.documentElement.classList.add('has-stage');
}

Hero.prototype.setSlides = function (slides) {
  this.slides = slides || [];
  this.dots.innerHTML = this.slides.map(function () { return '<i></i>'; }).join('');
  this.index = -1;
  this.go(0);
};

Hero.prototype.go = function (i, user) {
  var self = this;
  if (!this.slides.length) return;
  i = (i + this.slides.length) % this.slides.length;
  var same = i === this.index;
  this.index = i;
  var s = this.slides[i];
  // Image: fade in on the other layer, then let it zoom slowly.
  if (!same) this.showImage(s.bg || '', s.bgPos);
  // Text: re-run the entrance animation.
  this.content.classList.remove('in');
  this.el.classList.toggle('has-poster', !!s.poster);
  this.content.innerHTML = (s.poster ? '<img class="h-poster" src="' + U.esc(s.poster) + '" onerror="this.remove()" alt="">' : '') + (s.html || (
    (s.kicker ? '<div class="h-kicker">' + s.kicker + '</div>' : '') +
    '<div class="h-title">' + U.esc(s.title || '') + '</div>' +
    (s.meta ? '<div class="h-meta">' + s.meta + '</div>' : '') +
    '<div class="h-plot">' + U.esc(s.plot || '') + '</div>'));
  void this.content.offsetWidth;
  this.content.classList.add('in');
  U.$('.hb-t', this.btn1).textContent = s.primary ? s.primary.label : '';
  this.btn1.classList.toggle('hidden', !s.primary);
  U.$('.hb-t', this.btn2).textContent = s.secondary ? s.secondary.label : '';
  this.btn2.classList.toggle('hidden', !s.secondary);
  this.btnNext.classList.toggle('hidden', this.slides.length < 2);
  U.$$('i', this.dots).forEach(function (d, k) { d.classList.toggle('on', k === i); });
  if (s.onShow) s.onShow(s, this);
  clearTimeout(this.timer);
  var delay = this.opts.interval || 8000;
  this.timer = setTimeout(function () { self.go(self.index + 1); }, user ? delay * 1.5 : delay);
};

/* Shows another title (for example the focused card) without changing the slideshow list. */
Hero.prototype.preview = function (slide) {
  var idx = this.slides.indexOf(slide);
  this.previewing = null;
  if (idx >= 0) { if (idx !== this.index) this.go(idx, true); clearTimeout(this.timer); return; }
  clearTimeout(this.timer);
  this.slides.push(slide);
  this.go(this.slides.length - 1, true);
  this.slides.pop();
  this.previewing = slide;
  this.index = -1;
  clearTimeout(this.timer);
};

Hero.prototype.resume = function () {
  var self = this;
  clearTimeout(this.timer);
  this.timer = setTimeout(function () { self.go(Math.max(0, self.index) + 1); }, 5000);
};

/* Updates the slide that is showing, for example when its backdrop or ratings arrive. */
Hero.prototype.refresh = function (slide) {
  if (this.slides[this.index] !== slide && this.previewing !== slide) return;
  var meta = U.$('.h-meta', this.content);
  if (meta && slide.meta) meta.innerHTML = slide.meta;
  var plot = U.$('.h-plot', this.content);
  if (plot && slide.plot) plot.textContent = slide.plot;
  if (slide.bg && slide.bg !== this.currentBg) this.showImage(slide.bg, slide.bgPos);
  var hp = U.$('.h-poster', this.content);
  if (hp && !slide.poster) { hp.remove(); this.el.classList.remove('has-poster'); }
};

Hero.prototype.showImage = function (src, pos) {
  this.currentBg = src;
  this.layer = 1 - this.layer;
  var on = this.layers[this.layer], off = this.layers[1 - this.layer];
  if (!on) return;
  on.classList.remove('kb');
  on.style.backgroundImage = src ? 'url("' + src.replace(/"/g, '%22') + '")' : '';
  on.style.backgroundPosition = pos || 'center 20%';
  void on.offsetWidth;
  on.classList.add('show', 'kb');
  if (off) off.classList.remove('show');
};

Hero.prototype.destroy = function () {
  clearTimeout(this.timer);
  this.timer = null;
  if (this.opts.stage) {
    document.documentElement.classList.remove('has-stage');
    this.layers.forEach(function (l) { l.classList.remove('show', 'kb'); l.style.backgroundImage = ''; });
  }
};
