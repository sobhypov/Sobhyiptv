/*
 * Themes. Each one changes the layout, the cards, the slideshow and the motion, not only colors.
 *  nav:  'rail' (icons, opens on focus) | 'top' (tabs on top) | 'side' (full menu)
 *  card: 'poster' (tall) | 'wide' (16:9)
 *  hero: 'full' (edge to edge) | 'card' (floating card) | 'matches' (live scoreboard) | 'split'
 */
var THEMES = [
  { id: 'cinema', name: 'سينما', desc: 'أسود عميق وصور على الشاشة كلها', nav: 'rail', card: 'poster', hero: 'full',
    preview: ['#050505', '#e5484d', '#1a1a1a'] },
  { id: 'glass', name: 'زجاج', desc: 'ألوان شفق متحركة وكروت عريضة', nav: 'top', card: 'wide', hero: 'card',
    preview: ['#1b1440', '#7cc4ff', '#c58bff'] },
  { id: 'stadium', name: 'ملعب', desc: 'الماتشات في الواجهة وألوان نيون', nav: 'side', card: 'poster', hero: 'matches',
    preview: ['#06140f', '#b6f23c', '#0f2a20'] },
  { id: 'calm', name: 'ليلي هادي', desc: 'ألوان دافية وحركة خفيفة للسهر', nav: 'side', card: 'poster', hero: 'split',
    preview: ['#14110e', '#e0a84f', '#221d18'] },
  { id: 'neon', name: 'نيون', desc: 'أسود وفوشيا وسماوي بإضاءة متحركة', nav: 'top', card: 'wide', hero: 'card',
    preview: ['#08060f', '#ff3dbe', '#00e5ff'] },
  { id: 'royal', name: 'ملكي', desc: 'كحلي غامق ودهبي وصور على الشاشة كلها', nav: 'rail', card: 'poster', hero: 'full',
    preview: ['#080c1c', '#e8be5c', '#16203a'] },
  { id: 'ocean', name: 'محيط', desc: 'تركواز وأزرق هادي وكروت عريضة', nav: 'side', card: 'wide', hero: 'split',
    preview: ['#04141e', '#40e0d0', '#0b2a3a'] },
  { id: 'red', name: 'الأحمر', desc: 'أحمر وأبيض والماتشات في الواجهة', nav: 'top', card: 'poster', hero: 'matches',
    preview: ['#120406', '#e6282e', '#ffffff'] }
];

var FONTS = [
  { id: 'auto', name: 'حسب الثيم' },
  { id: 'plex', name: 'IBM Plex عربي', family: 'Lw Plex' },
  { id: 'readex', name: 'Readex Pro', family: 'Lw Readex' },
  { id: 'cairo', name: 'Cairo', family: 'Lw Cairo' },
  { id: 'tajawal', name: 'Tajawal', family: 'Lw Tajawal' }
];

var Theme = (function () {
  function current() {
    var id = Store.get('theme');
    return THEMES.filter(function (t) { return t.id === id; })[0] || THEMES[0];
  }

  function apply() {
    var t = current();
    var root = document.documentElement;
    THEMES.forEach(function (x) { root.classList.remove('theme-' + x.id); });
    root.classList.add('theme-' + t.id);
    root.setAttribute('data-nav', t.nav);
    root.setAttribute('data-card', t.card);
    root.classList.toggle('reduce-motion', Store.get('motion') === 'low');
    var f = Store.get('font') || 'auto';
    FONTS.forEach(function (x) { root.classList.remove('font-' + x.id); });
    if (f !== 'auto') root.classList.add('font-' + f);
    return t;
  }

  return { current: current, apply: apply };
})();
