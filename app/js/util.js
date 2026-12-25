/* Small helpers shared by every screen. */
var U = (function () {
  var AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  var AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function time(d) {
    d = d instanceof Date ? d : new Date(d);
    var h = d.getHours(), m = d.getMinutes();
    var suffix = h < 12 ? 'ص' : 'م';
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    return h12 + ':' + pad(m) + ' ' + suffix;
  }

  function dateLong(d) {
    d = d || new Date();
    return AR_DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + AR_MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }

  function dateShort(d) {
    return d.getDate() + ' ' + AR_MONTHS[d.getMonth()];
  }

  function ymd(d) { return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()); }

  function dur(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + ':' + pad(m) : m) + ':' + pad(s);
  }

  function b64(s) {
    if (!s) return '';
    try { return decodeURIComponent(escape(atob(s))); } catch (e) { try { return atob(s); } catch (e2) { return s; } }
  }

  function stripHtml(s) {
    var div = document.createElement('div');
    div.innerHTML = String(s || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, '');
    return (div.textContent || '').replace(/\s+/g, ' ').trim();
  }

  var toastTimer = null;
  function toast(msg, ms) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.add('hidden'); }, ms || 3500);
  }

  var loadingCount = 0;
  function loading(on, text) {
    loadingCount = Math.max(0, loadingCount + (on ? 1 : -1));
    $('#loading-text').textContent = text || 'جاري التحميل…';
    $('#loading').classList.toggle('hidden', loadingCount === 0);
  }

  function debounce(fn, ms) {
    var t = null;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }

  function img(src, cls) {
    if (!src) return '<span class="' + (cls || '') + '"></span>';
    return '<img class="' + (cls || '') + '" src="' + esc(src) + '" onerror="this.style.visibility=\'hidden\'" alt="">';
  }

  /* Club or channel logo with a clean fallback (initials) when the image is missing or fails. */
  function initials(name) {
    var w = String(name || '').replace(/[^\w\u0600-\u06FF ]/g, ' ').trim().split(/\s+/).filter(Boolean);
    if (!w.length) return '?';
    if (/[\u0600-\u06FF]/.test(w[0])) {
      var ar = function (x) { return /^ال/.test(x) && x.length > 3 ? x.charAt(2) : x.charAt(0); };
      return ar(w[0]) + (w[1] ? ' ' + ar(w[1]) : '');
    }
    return (w[0].charAt(0) + (w[1] ? w[1].charAt(0) : w[0].charAt(1) || '')).toUpperCase();
  }
  /* A channel badge for when the provider sends no logo: the brand word and the channel number,
     on a colour picked from the brand so the same family of channels looks the same. */
  function chBadge(name) {
    var n = String(name || '').replace(/[|\[\]()]/g, ' ').replace(/\s+/g, ' ').trim();
    var words = n.split(' ').filter(function (w) { return !/^(HD|FHD|SD|UHD|4K|HQ|LOW|MINI|NANO|PURE|H265|HEVC|\d+K|\d+(\.\d+)?M|\d\/\d+M|AR|EN|TV)$/i.test(w); });
    var brand = (words[0] || n.split(' ')[0] || '?').slice(0, 6);
    var numM = /(?:^|\s)(\d{1,3})(?=\s|$)/.exec(n.replace(/\b\d+(K|M)\b/gi, ' '));
    var h = 0; for (var i = 0; i < brand.length; i++) h = (h * 31 + brand.toUpperCase().charCodeAt(i)) % 360;
    return '<span class="chb" style="--h:' + h + '"><b>' + esc(brand) + '</b>' + (numM ? '<em>' + numM[1] + '</em>' : '') + '</span>';
  }
  function chLogo(src, name, cls) {
    var badge = chBadge(name);
    if (!src && typeof Logos !== 'undefined') src = Logos.get(name);
    if (!src) return '<span class="chl ' + (cls || '') + ' off" data-n="' + esc(name) + '">' + badge + '</span>';
    return '<span class="chl ' + (cls || '') + '"><img src="' + esc(src) + '" onerror="this.parentNode.classList.add(\'off\');this.remove()" alt="">' + badge + '</span>';
  }
  function logo(src, name, cls, fb) {
    var ini = '<i>' + (fb || esc(initials(name))) + '</i>';
    if (!src) return '<span class="tlg ' + (cls || '') + ' lg-fb">' + ini + '</span>';
    return '<span class="tlg ' + (cls || '') + '"><img src="' + esc(src) + '" onerror="this.parentNode.classList.add(\'lg-fb\');this.remove()" alt="">' + ini + '</span>';
  }

  function normalize(s) {
    return String(s || '').toLowerCase()
      .replace(/[إأآا]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[\u064B-\u0652]/g, '');
  }

  return {
    $: $, $$: $$, esc: esc, chLogo: chLogo, pad: pad, time: time, dateLong: dateLong, dateShort: dateShort, ymd: ymd, dur: dur,
    b64: b64, stripHtml: stripHtml, toast: toast, loading: loading, debounce: debounce, img: img, logo: logo, initials: initials, normalize: normalize
  };
})();
