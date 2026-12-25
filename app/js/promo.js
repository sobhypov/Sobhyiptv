/*
 * "Follow us" banner for the owner's own channels (TikTok, YouTube, Facebook), shown now and then
 * in a corner, animated, never covering the middle of the picture. Text, username, timing and
 * position are set in Settings.
 */
var PROMO_POSITIONS = [
  { id: 'bottom-left', name: 'تحت على الشمال' },
  { id: 'bottom-right', name: 'تحت على اليمين' },
  { id: 'top-left', name: 'فوق على الشمال' },
  { id: 'top-right', name: 'فوق على اليمين' },
  { id: 'top-center', name: 'فوق في النص' }
];

var Promo = (function () {
  var DEFAULT = { on: true, text: 'اشترك وتابعنا لمعرفة آخر أخبار السياحة والسفر', user: 'SobhyPOV', every: 15, dur: 15, pos: 'bottom-left', inPlayer: true };
  var timer = null, hideTimer = null;

  // Brand marks drawn in each platform's own colors (shapes from the CC0 Simple Icons set).
  var TT = 'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z';
  var YT = 'M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z';
  var FB = 'M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z';
  var LOGOS = {
    tiktok: '<svg viewBox="-3 -3 30 30"><rect x="-3" y="-3" width="30" height="30" rx="7" fill="#000"/><path d="' + TT + '" fill="#25F4EE" transform="translate(-.7 -.7)"/><path d="' + TT + '" fill="#FE2C55" transform="translate(.7 .7)"/><path d="' + TT + '" fill="#fff"/></svg>',
    youtube: '<svg viewBox="0 0 24 24"><path d="M9.2 8v8l7-4z" fill="#fff"/><path d="' + YT + '" fill="#FF0000"/></svg>',
    facebook: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12.2" r="11.2" fill="#fff"/><path d="' + FB + '" fill="#0866FF"/></svg>'
  };

  function cfg() {
    var c = Store.get('promo') || {};
    Object.keys(DEFAULT).forEach(function (k) { if (c[k] === undefined) c[k] = DEFAULT[k]; });
    return c;
  }
  function save(c) { Store.set('promo', c); schedule(); }

  function build(c) {
    var el = U.$('#promo');
    el.className = 'promo pos-' + c.pos;
    var user = String(c.user || '').replace(/^@/, '');
    el.innerHTML = '<div class="pr-glow"></div>' +
      '<div class="pr-logos">' + ['tiktok', 'youtube', 'facebook'].map(function (k, i) { return '<span class="pr-lg pr-' + k + '" style="--d:' + (i * 0.14) + 's">' + LOGOS[k] + '</span>'; }).join('') + '</div>' +
      '<div class="pr-text"><div class="pr-line">' + U.esc(c.text) + '</div>' +
      (user ? '<div class="pr-user"><b>@' + U.esc(user) + '</b><span>تيك توك · يوتيوب · فيسبوك</span></div>' : '') + '</div><span class="pr-shine"></span>';
    return el;
  }

  function show(force) {
    var c = cfg();
    if (!c.on && !force) return;
    if (!force && Player.isOpen() && !c.inPlayer) return;
    var el = build(c);
    el.classList.remove('hidden');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hide, Math.max(5, Number(c.dur) || 15) * 1000);
  }
  function hide() {
    var el = U.$('#promo');
    el.classList.remove('show');
    el.classList.add('leave');
    setTimeout(function () { el.classList.remove('leave'); if (!el.classList.contains('show')) el.classList.add('hidden'); }, 700);
  }

  function schedule() {
    clearInterval(timer);
    var c = cfg();
    if (!c.on) { hide(); return; }
    timer = setInterval(function () { show(false); }, Math.max(1, Number(c.every) || 15) * 60000);
  }

  function start() {
    schedule();
    setTimeout(function () { show(false); }, 20000);
  }

  return { cfg: cfg, save: save, show: show, hide: hide, start: start, LOGOS: LOGOS };
})();
