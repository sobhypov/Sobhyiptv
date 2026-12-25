/*
 * What's new on the user's Xtream server: the latest movies and series, for the home slideshow and rows.
 * Refreshed every 30 minutes. Uses the service's /json-top so the TV never parses the full catalogue.
 */
var Catalog = (function () {
  var cache = { at: 0, movies: [], series: [] };
  var MAX_AGE = 30 * 60 * 1000;

  function sub() { return Store.get('sub'); }

  function base(s) {
    var b = String(s.server || '').trim();
    if (!/^https?:\/\//i.test(b)) b = 'http://' + b;
    return b.replace(/\/+$/, '').replace(/\/(player_api|get|xmltv)\.php.*$/i, '');
  }

  function apiUrl(action) {
    var s = sub();
    return base(s) + '/player_api.php?username=' + encodeURIComponent(s.username) + '&password=' + encodeURIComponent(s.password) + '&action=' + action;
  }

  function top(action, field, fields) {
    var url = apiUrl(action);
    if (Net.proxy) {
      return fetch(Net.proxy + '/json-top?limit=24&sort=' + field + '&fields=' + fields.join(',') + '&url=' + encodeURIComponent(url), { cache: 'no-store' })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    }
    return Net.json(url, 90000).then(function (arr) {
      arr = Array.isArray(arr) ? arr : [];
      arr.sort(function (a, b) { return (Number(b[field]) || 0) - (Number(a[field]) || 0); });
      return arr.slice(0, 24);
    });
  }

  function load(force) {
    if (!IPTV.isXtream()) return Promise.resolve({ movies: [], series: [] });
    if (!force && cache.at && Date.now() - cache.at < MAX_AGE) return Promise.resolve(cache);
    return Promise.all([
      top('get_vod_streams', 'added', ['stream_id', 'name', 'stream_icon', 'container_extension', 'rating', 'added', 'tmdb', 'category_id']).catch(function () { return []; }),
      top('get_series', 'last_modified', ['series_id', 'category_id', 'name', 'cover', 'plot', 'rating', 'releaseDate', 'last_modified', 'genre', 'backdrop_path', 'tmdb']).catch(function () { return []; })
    ]).then(function (r) {
      // Keep locked (adult) categories out of the slideshow and rows.
      if (!Parental.active()) return r;
      return Promise.all([IPTV.loadVodCats().catch(function () { return []; }), IPTV.loadSeriesCats().catch(function () { return []; })]).then(function (cats) {
        var bad = {};
        cats[0].concat(cats[1]).forEach(function (cat) { if (Parental.isAdult(cat.name)) bad[String(cat.id)] = 1; });
        return [r[0].filter(function (v) { return !bad[String(v.category_id)] && !Parental.isAdult(v.name); }),
          r[1].filter(function (v) { return !bad[String(v.category_id)] && !Parental.isAdult(v.name); })];
      });
    }).then(function (r) {
      cache = {
        at: Date.now(),
        movies: r[0].map(function (v) {
          return { type: 'movie', id: v.stream_id, name: v.name, logo: v.stream_icon || '', ext: v.container_extension || 'mp4', rating: v.rating, added: Number(v.added) || 0, tmdb: v.tmdb || null, cat: v.category_id };
        }),
        series: r[1].map(function (s) {
          var bd = Array.isArray(s.backdrop_path) ? s.backdrop_path[0] : s.backdrop_path;
          return { type: 'series', id: s.series_id, name: s.name, logo: s.cover || '', plot: s.plot || '', rating: s.rating, year: s.releaseDate || '', genre: s.genre || '', backdrop: bd || '', added: Number(s.last_modified) || 0, tmdb: s.tmdb || null, cat: s.category_id };
        })
      };
      return cache;
    });
  }

  /* Full details for one title: provider info merged with online ratings. */
  function details(item) {
    var p = item.type === 'series'
      ? IPTV.seriesInfo(item.id).then(function (d) { return d.info || {}; }).catch(function () { return {}; })
      : IPTV.vodInfo(item.id);
    return p.then(function (info) {
      var bd = info.backdrop_path;
      if (Array.isArray(bd)) bd = bd[0];
      var d = {
        plot: info.plot || info.description || item.plot || '',
        genre: info.genre || item.genre || '',
        year: (info.releasedate || info.release_date || info.releaseDate || item.year || '').slice(0, 4),
        duration: info.duration || '',
        backdrop: bd || item.backdrop || '',
        rating: info.rating || item.rating,
        tmdb: info.tmdb_id || info.tmdb || item.tmdb || null,
        cast: info.cast || info.actors || '',
        director: info.director || '',
        trailer: info.youtube_trailer || info.trailer || ''
      };
      return Ratings.get({ name: item.name, tmdb: d.tmdb, year: d.year }, item.type).then(function (r) {
        d.ratings = r;
        if (r.backdrop) d.backdrop = r.backdrop;
        if (r.overview && !/[\u0600-\u06FF]/.test(d.plot)) d.plot = r.overview;
        return d;
      });
    });
  }

  /* Smart search over every movie and series on the server (done by the TV service so typing stays quick). */
  var full = {};
  function searchList(action, q, fields) {
    var url = apiUrl(action);
    if (Net.proxy) {
      return fetch(Net.proxy + '/json-search?limit=40&key=name&fields=' + fields.join(',') + '&q=' + encodeURIComponent(q) + '&url=' + encodeURIComponent(url), { cache: 'no-store' })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    }
    var p = full[action] && Date.now() - full[action].at < 20 * 60000 ? Promise.resolve(full[action].list)
      : Net.json(url, 90000).then(function (arr) { full[action] = { at: Date.now(), list: Array.isArray(arr) ? arr : [] }; return full[action].list; });
    return p.then(function (arr) { return Fuzzy.search(arr, q, function (x) { return x.name; }, 40); });
  }

  function search(q) {
    return Promise.all([
      searchList('get_vod_streams', q, ['stream_id', 'name', 'stream_icon', 'container_extension', 'rating', 'added', 'tmdb', 'category_id']).catch(function () { return []; }),
      searchList('get_series', q, ['series_id', 'name', 'cover', 'plot', 'rating', 'releaseDate', 'genre', 'backdrop_path', 'tmdb', 'category_id']).catch(function () { return []; })
    ]).then(function (r) {
      return {
        movies: r[0].map(function (v) { return { type: 'movie', id: v.stream_id, name: v.name, logo: v.stream_icon || '', ext: v.container_extension || 'mp4', rating: v.rating, added: Number(v.added) || 0, tmdb: v.tmdb || null, cat: v.category_id }; }),
        series: r[1].map(function (s) {
          var bd = Array.isArray(s.backdrop_path) ? s.backdrop_path[0] : s.backdrop_path;
          return { type: 'series', id: s.series_id, name: s.name, logo: s.cover || '', plot: s.plot || '', rating: s.rating, year: s.releaseDate || '', genre: s.genre || '', backdrop: bd || '', tmdb: s.tmdb || null };
        })
      };
    });
  }

  function play(item, onClose) {
    if (item.type === 'series') { App.go('series', { open: item }); return; }
    Player.play({ name: item.name, logo: item.logo, backdrop: item.backdrop || '', key: 'vod:' + item.id, playUrl: IPTV.vodUrl(item), type: 'movie' }, { kind: 'vod', onClose: onClose });
  }

  return { load: load, details: details, play: play, search: search, apiUrl: apiUrl };
})();
