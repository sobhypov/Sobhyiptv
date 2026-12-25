/*
 * Movie libraries built from the user's own subscription: Action, Horror and Top rated.
 * Ranking weighs the rating by how many people rated it (Bayesian average), so a 9.0 from
 * 20 votes does not beat an 8.4 from half a million. Vote counts come from IMDb (OMDb key)
 * or TMDB (TMDB key); without keys the provider's rating is used.
 * Also "tonight's picks": three movies a day chosen from what the user watches.
 */
var Library = (function () {
  var LIBS = [
    { id: 'top', name: 'الأعلى تقييماً', icon: 'trophy', re: null, tmdb: 'top' },
    { id: 'action', name: 'أكشن', icon: 'film', re: /action|أكشن|اكشن|حركة|مغامر|adventure|\bwar\b|حرب/i, tmdb: 28 },
    { id: 'horror', name: 'رعب', icon: 'moon', re: /horror|رعب|scary|مرعب|thriller|إثارة|اثارة|suspense|تشويق/i, tmdb: 27 },
    { id: 'arabic', name: 'أفلام عربي', icon: 'film', re: /arab|عرب|مصر|egypt|خليج|سعود|لبنان|سوري|مغرب|افلام عربي/i, tmdb: 'lang:ar' },
    { id: 'comedy', name: 'كوميدي', icon: 'film', re: /comedy|كوميد|كوميدي|ضحك/i, tmdb: 35 },
    { id: 'drama', name: 'دراما', icon: 'film', re: /drama|دراما/i, tmdb: 18 },
    { id: 'crime', name: 'جريمة', icon: 'film', re: /crime|جريم|بوليس|mafia|مافيا|gangster/i, tmdb: 80 },
    { id: 'scifi', name: 'خيال علمي', icon: 'film', re: /sci-?fi|science|خيال|fantasy|فانتازيا/i, tmdb: 878 },
    { id: 'family', name: 'عيلة وكرتون', icon: 'film', re: /kids|family|animation|anime|cartoon|كرتون|أطفال|اطفال|عائل|انمي|أنمي|رسوم/i, tmdb: '16|10751' },
    { id: 'romance', name: 'رومانسي', icon: 'film', re: /romance|romantic|رومانس|رومانسي|حب/i, tmdb: 10749 },
    { id: 'docs', name: 'وثائقي', icon: 'film', re: /docu|وثائق|وثائقي/i, tmdb: 99 }
  ];
  var LS = 'sobhy_lib_';
  var cache = {};

  /* Weighted score. v = number of votes, R = average out of 10. */
  function score(it) {
    if (it.imdbVotes) return bayes(Number(it.imdb), it.imdbVotes, 25000, 6.9);
    if (it.tmdbVotes) return bayes(Number(it.tmdb), it.tmdbVotes, 1500, 6.6);
    var r = Number(it.rating) || 0;
    if (r > 10) r = r / 10;
    return bayes(r, 40, 1500, 6.0);
  }
  function bayes(R, v, m, C) { return (v / (v + m)) * R + (m / (v + m)) * C; }

  function votesText(n) {
    if (!n) return '';
    if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + ' مليون تقييم';
    if (n >= 1000) return Math.round(n / 1000) + ' ألف تقييم';
    return n + ' تقييم';
  }

  function topFromServer(catIds) {
    var url = Catalog.apiUrl('get_vod_streams');
    var fields = 'stream_id,name,stream_icon,container_extension,rating,added,tmdb,category_id';
    if (!Net.proxy) return Promise.resolve([]);
    return fetch(Net.proxy + '/json-top?limit=100&sort=rating&fields=' + fields + (catIds ? '&cats=' + encodeURIComponent(catIds.join(',')) : '') + '&url=' + encodeURIComponent(url), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; });
  }

  /* Most-voted titles of a genre on TMDB, matched against the user's own server in one request. */
  function fromTmdb(lib) {
    var key = (Store.get('tmdbKey') || '').trim();
    if (!key || !Net.proxy) return Promise.resolve([]);
    var base = 'https://api.themoviedb.org/3/';
    var pages = [1, 2, 3, 4, 5].map(function (p) {
      var t = String(lib.tmdb);
      var u = t === 'top' ? base + 'movie/top_rated?api_key=' + encodeURIComponent(key) + '&page=' + p
        : base + 'discover/movie?api_key=' + encodeURIComponent(key) + (t.indexOf('lang:') === 0 ? '&with_original_language=' + t.slice(5) : '&with_genres=' + encodeURIComponent(t)) + '&sort_by=vote_count.desc&page=' + p;
      return Net.json(u, 15000).then(function (j) { return (j && j.results) || []; }).catch(function () { return []; });
    });
    return Promise.all(pages).then(function (r) {
      var list = [].concat.apply([], r);
      if (!list.length) return [];
      var names = [];
      list.forEach(function (m) { names.push(m.original_title || m.title || ''); });
      return fetch(Net.proxy + '/json-search?multi=1&key=name&fields=stream_id,name,stream_icon,container_extension,rating,added,tmdb,category_id&q=' +
        encodeURIComponent(names.join('|')) + '&url=' + encodeURIComponent(Catalog.apiUrl('get_vod_streams')), { cache: 'no-store' })
        .then(function (res) { return res.json(); })
        .then(function (hits) {
          var out = [];
          (hits || []).forEach(function (v, i) {
            if (!v) return;
            var t = list[i];
            v._tmdbAvg = t.vote_average; v._tmdbVotes = t.vote_count;
            out.push(v);
          });
          return out;
        });
    }).catch(function () { return []; });
  }

  function toItem(v) {
    var it = { type: 'movie', id: v.stream_id, name: v.name, logo: v.stream_icon || '', ext: v.container_extension || 'mp4', rating: v.rating, added: Number(v.added) || 0, tmdb: v.tmdb || null, cat: v.category_id };
    if (v._tmdbVotes) { it.tmdb = it.tmdb || null; it.tmdbAvg = v._tmdbAvg; it.tmdbVotes = v._tmdbVotes; it.tmdbScore = v._tmdbAvg; }
    return it;
  }

  function sortList(list) {
    list.forEach(function (it) {
      if (it.tmdbVotes && !it.imdbVotes) { it.tmdb = it.tmdb || null; }
      var s = it.imdbVotes ? score({ imdb: it.imdb, imdbVotes: it.imdbVotes })
        : it.tmdbVotes ? score({ tmdb: it.tmdbAvg, tmdbVotes: it.tmdbVotes })
        : score({ rating: it.rating });
      it.score = s;
    });
    list.sort(function (a, b) { return b.score - a.score; });
    list.forEach(function (it, i) { it.rank = i + 1; });
    return list;
  }

  /* Loads a library. onUpdate(list) is called again as vote counts arrive. */
  /* Libraries are kept on the TV, so they open at once; an old copy is refreshed in the background
     and shown again through onUpdate when the new list comes. */
  function load(libId, onUpdate) {
    var hit = cache[libId];
    if (!hit) { try { hit = JSON.parse(localStorage.getItem(LS + libId) || 'null'); if (hit) cache[libId] = hit; } catch (e) { hit = null; } }
    if (hit && hit.list && hit.list.length) {
      if (Date.now() - hit.at > 6 * 3600000 && !hit.busy) {
        hit.busy = true;
        build(libId, onUpdate).then(function (l) { hit.busy = false; if (onUpdate && l.length) onUpdate(l); }, function () { hit.busy = false; });
      }
      return Promise.resolve(hit.list);
    }
    return build(libId, onUpdate);
  }

  function build(libId, onUpdate) {
    var lib = LIBS.filter(function (l) { return l.id === libId; })[0];
    return IPTV.loadVodCats().catch(function () { return []; }).then(function (cats) {
      var bad = {}, good = [];
      cats.forEach(function (c) {
        if (Parental.active() && Parental.isAdult(c.name)) { bad[String(c.id)] = 1; return; }
        if (lib.re && lib.re.test(c.name)) good.push(String(c.id));
      });
      var fromCats = lib.re ? (good.length ? topFromServer(good) : Promise.resolve([])) : topFromServer(null);
      return Promise.all([fromCats, fromTmdb(lib)]).then(function (r) {
        var seen = {}, list = [];
        r[1].concat(r[0]).forEach(function (v) {
          if (!v || seen[v.stream_id] || bad[String(v.category_id)] || (Parental.active() && Parental.isAdult(v.name))) return;
          seen[v.stream_id] = 1;
          list.push(toItem(v));
        });
        sortList(list);
        cache[libId] = { at: Date.now(), list: list };
        save(libId);
        enrich(list, function (l) { save(libId); if (onUpdate) onUpdate(l); });
        return list;
      });
    });
  }

  function save(libId) {
    var c = cache[libId];
    if (!c || !c.list.length) return;
    try { localStorage.setItem(LS + libId, JSON.stringify({ at: c.at, list: c.list.slice(0, 120) })); } catch (e) { /* full */ }
  }

  /* Adds IMDb / TMDB vote counts to the first titles, a few at a time, then re-ranks. */
  function enrich(list, onUpdate) {
    if (!Ratings.hasKeys()) return;
    var todo = list.slice(0, 48), i = 0, running = 0, changed = false;
    var flush = U.debounce(function () { if (changed && onUpdate) { sortList(list); onUpdate(list); changed = false; } }, 600);
    function next() {
      while (running < 4 && i < todo.length) {
        (function (it) {
          running++;
          Ratings.get({ name: it.name, tmdb: it.tmdb }, 'movie').then(function (r) {
            if (r.imdb && r.imdbVotes) { it.imdb = r.imdb; it.imdbVotes = r.imdbVotes; changed = true; }
            if (r.tmdb && r.votes && !it.tmdbVotes) { it.tmdbAvg = r.tmdb; it.tmdbVotes = r.votes; changed = true; }
            it.ratings = r;
          }).then(function () { running--; flush(); next(); }, function () { running--; next(); });
        })(todo[i++]);
      }
    }
    next();
  }

  function card(it) {
    var short = function (n) { return n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + ' مليون' : n >= 1000 ? Math.round(n / 1000) + ' ألف' : String(n); };
    var line = it.imdbVotes ? '★ ' + it.imdb + ' · ' + short(it.imdbVotes)
      : it.tmdbVotes ? '★ ' + Number(it.tmdbAvg).toFixed(1) + ' · ' + short(it.tmdbVotes)
      : (Number(it.rating) > 0 ? '★ ' + Number(it.rating).toFixed(1) : '');
    return '<span class="lib-rank">' + it.rank + '</span>' + Cards.media(it).replace('<span class="cr">', '<span class="cr">' + U.esc(line) + '</span><span class="cr-old">');
  }

  return { LIBS: LIBS, load: load, card: card, votesText: votesText, score: score };
})();

Screens.library = {
  title: 'المكتبات', nav: 'المكتبات', icon: 'trophy',
  mount: function (root, params) {
    var self = this;
    if (!IPTV.hasSub()) return noSubPanel(root, 'لسه مفيش اشتراك');
    if (!IPTV.isXtream()) return noSubPanel(root, 'المكتبات بتشتغل مع اشتراك Xtream بس.');
    self.ui = mediaBrowser(root, {
      type: 'movie', catTitle: 'المكتبات', hint: 'مرتّبة بالتقييم وعدد المقيّمين · OK للتفاصيل', render: Library.card,
      load: function (lib) {
        return Library.load(lib.id, function (list) {
          if (self.ui && self.ui.cats.current() === lib) self.ui.grid.setItems(list, self.ui.grid.index);
        }).then(function (list) {
          if (!list.length) throw new Error(lib.re ? 'مش لاقي في اشتراكك تصنيف ' + lib.name + '. لو ضفت مفتاح TMDB المجاني من الإعدادات هدوّر على أشهر أفلام ' + lib.name + ' جوه اشتراكك.' : 'مفيش أفلام بتقييم في اشتراكك.');
          return list;
        });
      },
      onSelect: function (it) { Trailer.stopStage(); Details.open(it, self.ui.grid.el); }
    });
    var libs = Library.LIBS.map(function (l) { return { id: l.id, name: l.name, re: l.re }; });
    var start = 0;
    if (params && params.lib) libs.forEach(function (l, i) { if (l.id === params.lib) start = i; });
    self.ui.cats.setItems(libs, start);
    var note = h('<div class="lib-note">' + (Ratings.hasKeys()
      ? 'الترتيب بيحسب التقييم وعدد الناس اللي قيّمت مع بعض، فالفيلم اللي واخد 9 من 20 شخص مش هيسبق فيلم واخد 8.4 من نص مليون.'
      : 'ضيف مفتاح TMDB أو OMDb المجاني من الإعدادات عشان الترتيب يحسب عدد المقيّمين كمان. دلوقتي مرتّبة بتقييم سيرفر الاشتراك.') + '</div>');
    U.$('.ms-cats', self.ui.wrap).appendChild(note);
  },
  unmount: function () { if (this.ui && this.ui.destroy) this.ui.destroy(); this.ui = null; },
  back: function () {
    if (this.ui && this.ui.grid && Nav.current() === this.ui.grid.el) { Nav.focus(this.ui.cats.el); return true; }
    return false;
  }
};

/* Three movies a day, chosen from what the user watches (categories and genres they like). */
var Picks = (function () {
  var KEY = 'lawhati_picks' + (Store.get('viewer') || '');

  function seeded(seed) { var x = seed; return function () { x = (x * 9301 + 49297) % 233280; return x / 233280; }; }
  function dayNum() { var d = new Date(); return d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate(); }

  /* Called when a movie starts from the details page: remembers its category and genres. */
  function note(item, genre) {
    var t = Store.get('taste') || { cats: {}, genres: {}, names: {} };
    if (item.cat) t.cats[item.cat] = (t.cats[item.cat] || 0) + 1;
    String(genre || '').split(/\s*[,،·|/]\s*/).forEach(function (g) { g = g.trim(); if (g) t.genres[g] = (t.genres[g] || 0) + 1; });
    t.names[item.id] = 1;
    Store.set('taste', t);
  }

  function today() {
    try { var c = JSON.parse(localStorage.getItem(KEY) || 'null'); if (c && c.day === dayNum() && c.items.length) return Promise.resolve(c.items); } catch (e) { /* ignore */ }
    if (!IPTV.isXtream()) return Promise.resolve([]);
    var t = Store.get('taste') || { cats: {}, genres: {}, names: {} };
    var watched = t.names || {};
    History.continueList().forEach(function (it) { var m = /^vod:(\d+)/.exec(it.key || ''); if (m) watched[m[1]] = 1; });
    var cats = Object.keys(t.cats || {}).sort(function (a, b) { return t.cats[b] - t.cats[a]; }).slice(0, 3);
    var rnd = seeded(dayNum());
    return IPTV.loadVodCats().catch(function () { return []; }).then(function (allCats) {
      var catName = {};
      allCats.forEach(function (c) { catName[String(c.id)] = c.name; });
      var sources = cats.map(function (c) {
        return IPTV.loadVod(c).then(function (l) { return l.map(function (x) { x.type = 'movie'; x.reason = 'علشان بتحب ' + (catName[c] || 'النوع ده'); x.weight = t.cats[c]; return x; }); }).catch(function () { return []; });
      });
      sources.push(Library.load('top').then(function (l) { return l.slice(0, 30).map(function (x) { var y = Object.assign({}, x); y.reason = 'من الأعلى تقييماً في اشتراكك'; y.weight = 0; return y; }); }).catch(function () { return []; }));
      return Promise.all(sources).then(function (r) {
        var pool = [], seen = {};
        [].concat.apply([], r).forEach(function (x) {
          if (seen[x.id] || watched[x.id] || (Parental.active() && Parental.isAdult(x.name))) return;
          seen[x.id] = 1;
          x._s = (x.score ? x.score + 0.8 : (Number(x.rating) || 6) * 0.85) + x.weight * 0.8 + rnd() * 2.5;
          pool.push(x);
        });
        pool.sort(function (a, b) { return b._s - a._s; });
        var out = [], usedReason = {};
        pool.forEach(function (x) { if (out.length < 3 && !usedReason[x.reason + out.length % 2]) { out.push(x); usedReason[x.reason + out.length % 2] = 1; } });
        pool.forEach(function (x) { if (out.length < 3 && out.indexOf(x) < 0) out.push(x); });
        out = out.slice(0, 3).map(function (x) { return { type: 'movie', id: x.id, name: x.name, logo: x.logo, ext: x.ext, rating: x.rating, cat: x.cat, reason: x.reason }; });
        try { localStorage.setItem(KEY, JSON.stringify({ day: dayNum(), items: out })); } catch (e) { /* ignore */ }
        return out;
      });
    });
  }

  function card(it) {
    var c = Ratings.clean(it.name);
    return '<div class="pk-poster">' + (it.logo ? '<img src="' + U.esc(it.logo) + '" onerror="this.remove()" alt="">' : '') + '</div>' +
      '<div class="pk-body"><div class="pk-k">' + ICONS.icon('star') + ' ترشيح الليلة</div><div class="pk-t">' + U.esc(c.title || it.name) + '</div>' +
      '<div class="pk-r">' + U.esc(it.reason || '') + '</div>' + (Number(it.rating) > 0 ? '<div class="pk-s">★ ' + Number(it.rating).toFixed(1) + '</div>' : '') + '</div><span class="cshine"></span>';
  }

  return { today: today, note: note, card: card };
})();
