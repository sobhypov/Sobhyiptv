/*
 * Online ratings, plots and backdrops.
 * - TMDB (free key from themoviedb.org): rating, Arabic plot, wide backdrop images.
 * - OMDb (free key from omdbapi.com): IMDb rating and Rotten Tomatoes score.
 * Without keys the app shows the rating your IPTV provider sends.
 * Results are kept on the TV for 7 days so the same title is not asked twice.
 */
var Ratings = (function () {
  var KEY = 'lawhati_rc';
  var TTL = 7 * 86400000;
  var mem = null;
  var inflight = {};

  function load() {
    if (mem) return mem;
    try { mem = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { mem = {}; }
    return mem;
  }

  var save = U.debounce(function () {
    var m = load();
    var keys = Object.keys(m);
    if (keys.length > 500) {
      keys.sort(function (a, b) { return m[a].at - m[b].at; });
      keys.slice(0, keys.length - 400).forEach(function (k) { delete m[k]; });
    }
    try { localStorage.setItem(KEY, JSON.stringify(m)); } catch (e) { mem = {}; try { localStorage.removeItem(KEY); } catch (e2) { /* ignore */ } }
  }, 1500);

  /* "AR - Movie Name (2023) [4K]" -> { title: "Movie Name", year: "2023" } */
  function clean(name) {
    var s = String(name || '');
    var year = '';
    var m = /[(\[]\s*((?:19|20)\d{2})\s*[)\]]/.exec(s) || /\s((?:19|20)\d{2})\s*$/.exec(s);
    if (m) year = m[1];
    s = s.replace(/^\s*(\|[^|]{1,12}\||\[[^\]]{1,12}\]|[A-Z]{2,4}\s*[-:|]\s+)/, '')
      .replace(/[(\[]\s*(?:19|20)\d{2}\s*[)\]]/g, '')
      .replace(/\b(4K|UHD|FHD|HD|SD|HEVC|H\.?265|MULTI|VOSTFR|DUBBED|مدبلج|مترجم)\b/gi, '')
      .replace(/\s((?:19|20)\d{2})\s*$/, '')
      .replace(/[\[\]|]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
    return { title: s, year: year };
  }

  function keys() {
    return { tmdb: (Store.get('tmdbKey') || '').trim(), omdb: (Store.get('omdbKey') || '').trim() };
  }

  function tmdb(type, item, c, key) {
    var kind = type === 'series' ? 'tv' : 'movie';
    var base = 'https://api.themoviedb.org/3/';
    var url;
    if (item.tmdb) url = base + kind + '/' + encodeURIComponent(item.tmdb) + '?api_key=' + encodeURIComponent(key) + '&language=ar';
    else url = base + 'search/' + kind + '?api_key=' + encodeURIComponent(key) + '&language=ar&query=' + encodeURIComponent(c.title) +
      (c.year ? (kind === 'tv' ? '&first_air_date_year=' : '&year=') + c.year : '');
    return Net.json(url, 12000).then(function (d) {
      var r = d && d.results ? d.results[0] : d;
      if (!r || r.success === false) return {};
      return {
        tmdbId: r.id || null,
        tmdb: r.vote_average ? Math.round(r.vote_average * 10) / 10 : null,
        votes: r.vote_count || 0,
        overview: r.overview || '',
        backdrop: r.backdrop_path ? 'https://image.tmdb.org/t/p/w1280' + r.backdrop_path : '',
        poster: r.poster_path ? 'https://image.tmdb.org/t/p/w500' + r.poster_path : '',
        year: (r.release_date || r.first_air_date || '').slice(0, 4)
      };
    }).catch(function () { return {}; });
  }

  function omdb(type, c, key) {
    var url = 'https://www.omdbapi.com/?apikey=' + encodeURIComponent(key) + '&t=' + encodeURIComponent(c.title) +
      (c.year ? '&y=' + c.year : '') + '&type=' + (type === 'series' ? 'series' : 'movie');
    return Net.json(url, 12000).then(function (d) {
      if (!d || d.Response === 'False') return {};
      var rt = (d.Ratings || []).filter(function (x) { return /Rotten/i.test(x.Source); })[0];
      var votes = Number(String(d.imdbVotes || '').replace(/[^\d]/g, '')) || 0;
      return { imdb: d.imdbRating && d.imdbRating !== 'N/A' ? d.imdbRating : null, imdbVotes: votes || null, rt: rt ? rt.Value : null };
    }).catch(function () { return {}; });
  }

  /* item: { name, tmdb?, year? }; type: 'movie' | 'series'. Resolves to {} when nothing is known. */
  function get(item, type) {
    var k = keys();
    if (!k.tmdb && !k.omdb) return Promise.resolve({});
    var c = clean(item.name);
    if (item.year && !c.year) c.year = String(item.year).slice(0, 4);
    if (!c.title) return Promise.resolve({});
    var id = type + ':' + (item.tmdb || (c.title.toLowerCase() + ':' + c.year));
    var m = load();
    if (m[id] && Date.now() - m[id].at < TTL) return Promise.resolve(m[id].v);
    if (inflight[id]) return inflight[id];
    inflight[id] = Promise.all([k.tmdb ? tmdb(type, item, c, k.tmdb) : {}, k.omdb ? omdb(type, c, k.omdb) : {}]).then(function (r) {
      var v = {};
      [r[0], r[1]].forEach(function (o) { Object.keys(o).forEach(function (x) { if (o[x]) v[x] = o[x]; }); });
      m[id] = { at: Date.now(), v: v };
      save();
      delete inflight[id];
      return v;
    });
    return inflight[id];
  }

  /* Small rating chips: online ratings when known, otherwise the provider's. */
  function chips(r, providerRating) {
    var out = [];
    if (r && r.imdb) out.push('<span class="chip imdb">IMDb ' + U.esc(r.imdb) + '</span>');
    if (r && r.tmdb) out.push('<span class="chip tmdb">TMDB ' + U.esc(r.tmdb) + '</span>');
    if (r && r.rt) out.push('<span class="chip rt">RT ' + U.esc(r.rt) + '</span>');
    if (!out.length && providerRating && Number(providerRating) > 0) out.push('<span class="chip">★ ' + U.esc(Number(providerRating).toFixed(1)) + '</span>');
    return out.join('');
  }

  function clearCache() { mem = {}; try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } }

  return { get: get, chips: chips, clean: clean, clearCache: clearCache, hasKeys: function () { var k = keys(); return !!(k.tmdb || k.omdb); } };
})();
