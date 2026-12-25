/* Settings saved on the TV only (localStorage of the app). */
var LEAGUES = [
  { id: 'uefa.champions', name: 'دوري أبطال أوروبا' },
  { id: 'eng.1', name: 'الدوري الإنجليزي' },
  { id: 'esp.1', name: 'الدوري الإسباني' },
  { id: 'ita.1', name: 'الدوري الإيطالي' },
  { id: 'ger.1', name: 'الدوري الألماني' },
  { id: 'fra.1', name: 'الدوري الفرنسي' },
  { id: 'egy.1', name: 'الدوري المصري', s365: 552 },
  { id: 'egy.cup', name: 'كأس مصر', s365: 553 },
  { id: 'egy.lcup', name: 'كأس الرابطة المصرية', s365: 7808 },
  { id: 'caf.conf', name: 'الكونفدرالية الأفريقية', s365: 627 },
  { id: 'ksa.1', name: 'الدوري السعودي' },
  { id: 'uefa.europa', name: 'الدوري الأوروبي' },
  { id: 'uefa.europa.conf', name: 'دوري المؤتمر الأوروبي' },
  { id: 'eng.fa', name: 'كأس الاتحاد الإنجليزي' },
  { id: 'esp.copa_del_rey', name: 'كأس ملك إسبانيا' },
  { id: 'eng.league_cup', name: 'كأس الرابطة الإنجليزية' },
  { id: 'uefa.nations', name: 'دوري الأمم الأوروبية' },
  { id: 'fifa.friendly', name: 'مباريات ودية دولية' }
];

var FREE_LISTS = [
  { id: 'ara', name: 'كل القنوات العربية', url: 'https://iptv-org.github.io/iptv/languages/ara.m3u' },
  { id: 'eg', name: 'قنوات مصر', url: 'https://iptv-org.github.io/iptv/countries/eg.m3u' },
  { id: 'sa', name: 'قنوات السعودية', url: 'https://iptv-org.github.io/iptv/countries/sa.m3u' },
  { id: 'ae', name: 'قنوات الإمارات', url: 'https://iptv-org.github.io/iptv/countries/ae.m3u' },
  { id: 'sports', name: 'رياضة (عالمي)', url: 'https://iptv-org.github.io/iptv/categories/sports.m3u' },
  { id: 'news', name: 'أخبار (عالمي)', url: 'https://iptv-org.github.io/iptv/categories/news.m3u' },
  { id: 'kids', name: 'أطفال (عالمي)', url: 'https://iptv-org.github.io/iptv/categories/kids.m3u' },
  { id: 'docs', name: 'وثائقي (عالمي)', url: 'https://iptv-org.github.io/iptv/categories/documentary.m3u' }
];

var Store = (function () {
  var PREFIX = 'lawhati_';
  var DEFAULTS = {
    sub: null,
    feeds: [
      { name: 'بي بي سي عربي', url: 'https://feeds.bbci.co.uk/arabic/rss.xml' },
      { name: 'سكاي نيوز عربية', url: 'https://www.skynewsarabia.com/web/rss' },
      { name: 'فرانس 24 عربي', url: 'https://www.france24.com/ar/rss' },
      { name: 'دويتشه فيله عربي', url: 'https://rss.dw.com/rdf/rss-ar-all' },
      { name: 'الجزيرة نت', url: 'https://www.aljazeera.net/aljazeerarss/a7c186be-1baa-4bd4-9d80-a84db769f779/73d0e1b4-532f-45ef-b135-bfdff8b8cab9' }
    ],
    leagues: ['egy.1', 'egy.cup', 'caf.conf', 'uefa.champions', 'eng.1', 'esp.1', 'ita.1', 'ger.1', 'fra.1', 'ksa.1', 'uefa.europa'],
    freeLists: ['ara', 'eg', 'sa', 'ae', 'sports', 'news', 'kids', 'docs'],
    player: { engine: 'auto', liveFormat: 'auto' },
    theme: 'cinema',
    motion: 'full',
    tmdbKey: '',
    omdbKey: '',
    favorites: [],
    lastChannel: null,
    font: 'auto',
    city: { name: 'الإسكندرية', lat: 31.2001, lon: 29.9187 },
    follow: { teams: [], matches: [] },
    alertLead: 15,
    goalAlerts: true,
    trailers: true,
    leagueChannel: {},
    devotionalPrefs: {}, devotionalFavs: [], devotionalRecent: [], devotionalLists: [], devotionalProgress: {},
    newsPrefs: { politics: true, sports: true, arts: true, movies: true, series: true, other: true },
    radioFavs: [],
    watchlist: [], reminders: [], hideScores: false, mediaFilter: null,
    subtitleSize: 38, deduplicate: false, xmltv: null, searches: []
  };

  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }

  var personal = 'favorites progress recent searches lastChannel radioFavs taste follow reminders hideScores watchlist mediaFilter'.split(' ');
  function storageKey(k) {
    var viewer = personal.indexOf(k) >= 0 && get('viewer');
    return PREFIX + (viewer ? 'viewer' + viewer + '_' : '') + k;
  }
  function get(k) {
    try {
      var v = localStorage.getItem(storageKey(k));
      if (v != null) return JSON.parse(v);
    } catch (e) { /* ignore */ }
    return clone(DEFAULTS[k]);
  }

  function set(k, v) {
    try { localStorage.setItem(storageKey(k), JSON.stringify(v)); return true; } catch (e) { U.toast('تعذّر حفظ الإعدادات على التليفزيون'); }
  }

  function reset() {
    Object.keys(DEFAULTS).forEach(function (k) { try { localStorage.removeItem(storageKey(k)); } catch (e) { /* ignore */ } });
  }

  function isFav(key) {
    return get('favorites').some(function (f) { return f.key === key; });
  }

  function toggleFav(ch) {
    var favs = get('favorites');
    var i = -1;
    favs.forEach(function (f, idx) { if (f.key === ch.key) i = idx; });
    if (i >= 0) favs.splice(i, 1);
    else favs.push({ key: ch.key, name: ch.name, logo: ch.logo || '', url: ch.url || '', src: ch.src, group: ch.group, tvgId: ch.tvgId, streamId: ch.streamId || null, num: ch.num || null });
    set('favorites', favs);
    return i < 0;
  }

  return { get: get, set: set, reset: reset, isFav: isFav, toggleFav: toggleFav, DEFAULTS: DEFAULTS };
})();
