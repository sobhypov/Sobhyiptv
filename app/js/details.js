/*
 * Trailers (YouTube embeds) and the title details page: backdrop, ratings, plot, the trailer playing
 * quietly behind, the cast with photos and similar titles you can open from your own subscription.
 * Cast photos, trailers and similar titles come from TMDB when a free key is set; otherwise the
 * provider's own info (cast names, trailer) is used.
 */
var Trailer = (function () {
  function keyOf(v) {
    var s = String(v || '').trim();
    var m = /(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/.exec(s);
    if (m) return m[1];
    return /^[\w-]{11}$/.test(s) ? s : '';
  }

  function src(key, sound) {
    var o = location.origin && location.origin !== 'null' ? '&origin=' + encodeURIComponent(location.origin) : '';
    return 'https://www.youtube-nocookie.com/embed/' + key + '?autoplay=1&controls=0&rel=0&modestbranding=1&playsinline=1&iv_load_policy=3&disablekb=1&fs=0&loop=1&playlist=' + key +
      '&mute=' + (sound ? '0' : '1') + o;
  }

  function frame(key, sound) {
    var f = document.createElement('iframe');
    f.className = 'trailer-frame';
    f.setAttribute('allow', 'autoplay; encrypted-media');
    f.setAttribute('tabindex', '-1');
    f.setAttribute('frameborder', '0');
    f.src = src(key, sound);
    return f;
  }

  /* Quiet trailer behind the movies grid (on the full-screen stage). */
  var stageEl = null;
  function stage(key) {
    stopStage();
    if (!key || Store.get('trailers') === false || busy()) return;
    var holder = document.getElementById('stage-trailer');
    stageEl = frame(key, false);
    holder.appendChild(stageEl);
    setTimeout(function () { if (stageEl) holder.classList.add('show'); }, 1800);
  }
  function stopStage() {
    var holder = document.getElementById('stage-trailer');
    if (!holder) return;
    holder.classList.remove('show');
    var f = stageEl;
    stageEl = null;
    setTimeout(function () { if (f && f.parentNode) f.parentNode.removeChild(f); }, 600);
  }

  /* The TV gives one app one sound output. A muted trailer still holds it, and then a channel or the
     radio plays with no sound. So no quiet trailer runs while anything else plays, and every
     trailer is removed at once (not after the fade) before playback starts. */
  function busy() {
    return (typeof Player !== 'undefined' && Player.isOpen()) ||
      (typeof Radio !== 'undefined' && (Radio.playing() || Radio.loading()));
  }
  function silence() {
    var holder = document.getElementById('stage-trailer');
    if (holder) holder.classList.remove('show');
    stageEl = null;
    U.$$('iframe.trailer-frame').forEach(function (f) {
      try { f.src = 'about:blank'; } catch (e) { /* ignore */ }
      if (f.parentNode) f.parentNode.removeChild(f);
    });
    U.$$('.dt-trailer.show').forEach(function (b) { b.classList.remove('show'); });
  }

  return { keyOf: keyOf, frame: frame, src: src, stage: stage, stopStage: stopStage, busy: busy, silence: silence };
})();

var Details = (function () {
  var el = null, item = null, backTo = null, dwell = null, data = null, full = false;

  function tmdbExtra(it, d) {
    var key = (Store.get('tmdbKey') || '').trim();
    if (!key) return Promise.resolve(null);
    var kind = it.type === 'series' ? 'tv' : 'movie';
    var base = 'https://api.themoviedb.org/3/';
    var idP = d.tmdb ? Promise.resolve(d.tmdb) : (d.ratings && d.ratings.tmdbId ? Promise.resolve(d.ratings.tmdbId) : Net.json(base + 'search/' + kind + '?api_key=' + encodeURIComponent(key) + '&query=' + encodeURIComponent(Ratings.clean(it.name).title || it.name), 12000)
      .then(function (j) { return j && j.results && j.results[0] ? j.results[0].id : null; }));
    return idP.then(function (id) {
      if (!id) return null;
      return Net.json(base + kind + '/' + encodeURIComponent(id) + '?api_key=' + encodeURIComponent(key) + '&language=ar&append_to_response=credits,videos,recommendations&include_video_language=ar,en,null', 15000);
    }).then(function (j) {
      if (!j) return null;
      var vids = ((j.videos && j.videos.results) || []).filter(function (v) { return v.site === 'YouTube' && /Trailer|Teaser/.test(v.type); });
      vids.sort(function (a, b) { return (b.iso_639_1 === 'ar') - (a.iso_639_1 === 'ar') || (b.type === 'Trailer') - (a.type === 'Trailer'); });
      return {
        trailer: vids[0] ? vids[0].key : '',
        cast: ((j.credits && j.credits.cast) || []).slice(0, 16).map(function (c) { return { id: c.id, name: c.name, role: c.character || '', photo: c.profile_path ? 'https://image.tmdb.org/t/p/w185' + c.profile_path : '' }; }),
        director: ((j.credits && j.credits.crew) || []).filter(function (c) { return c.job === 'Director'; }).map(function (c) { return c.name; }).slice(0, 2).join('، '),
        recs: ((j.recommendations && j.recommendations.results) || []).slice(0, 18).map(function (r) {
          return { title: r.title || r.name || '', original: r.original_title || r.original_name || '', poster: r.poster_path ? 'https://image.tmdb.org/t/p/w342' + r.poster_path : '', rating: r.vote_average, year: (r.release_date || r.first_air_date || '').slice(0, 4) };
        })
      };
    }).catch(function () { return null; });
  }

  /* Finds which recommended titles are on the user's own server, in one request. */
  function inLibrary(it, recs) {
    if (!recs.length || !Net.proxy) return Promise.resolve([]);
    var action = it.type === 'series' ? 'get_series' : 'get_vod_streams';
    var names = recs.map(function (r) { return r.original || r.title; }).concat(recs.map(function (r) { return r.title; }));
    return fetch(Net.proxy + '/json-search?multi=1&key=name&fields=' + (it.type === 'series' ? 'series_id,name,cover,rating,plot,backdrop_path' : 'stream_id,name,stream_icon,rating,container_extension') +
      '&q=' + encodeURIComponent(names.join('|')) + '&url=' + encodeURIComponent(Catalog.apiUrl(action)), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (hits) {
        var out = [], seen = {};
        (hits || []).forEach(function (v) {
          if (!v) return;
          var id = v.stream_id || v.series_id;
          if (seen[id] || id === it.id) return;
          seen[id] = 1;
          out.push(it.type === 'series'
            ? { type: 'series', id: v.series_id, name: v.name, logo: v.cover || '', rating: v.rating, plot: v.plot || '', backdrop: Array.isArray(v.backdrop_path) ? v.backdrop_path[0] : (v.backdrop_path || '') }
            : { type: 'movie', id: v.stream_id, name: v.name, logo: v.stream_icon || '', rating: v.rating, ext: v.container_extension || 'mp4' });
        });
        return out;
      }).catch(function () { return []; });
  }

  /* Without TMDB: titles from the same category on the server. */
  function sameCategory(it) {
    if (!it.cat || it.type === 'series') return Promise.resolve([]);
    return IPTV.loadVod(it.cat).then(function (l) {
      return l.filter(function (x) { return x.id !== it.id; }).sort(function (a, b) { return (Number(b.rating) || 0) - (Number(a.rating) || 0); }).slice(0, 18)
        .map(function (x) { x.type = 'movie'; return x; });
    }).catch(function () { return []; });
  }

  function castCard(c) {
    return '<div class="cast-ph">' + U.logo(c.photo, c.name, 'cast-img') + '</div><div class="cast-nm">' + U.esc(c.name) + '</div><div class="cast-role">' + U.esc(c.role || '') + '</div>';
  }

  function open(it, from) {
    item = it; backTo = from || Nav.current(); data = null; full = false;
    el = U.$('#details');
    var c = Ratings.clean(it.name);
    var series = it.type === 'series';
    var prog = !series ? History.getProgress('vod:' + it.id) : null;
    el.innerHTML = '<div class="dt-bg"></div><div class="dt-trailer"></div><div class="dt-scrim"></div>' +
      '<div class="dt-scroll"><div class="dt-inner">' +
      '<div class="dt-hero"><div class="dt-kicker"><span class="h-tag">' + (series ? 'مسلسل' : 'فيلم') + '</span></div>' +
      '<div class="dt-title">' + U.esc(c.title || it.name) + '</div><div class="dt-meta">' + Ratings.chips({}, it.rating) + (c.year ? '<span class="chip plain">' + U.esc(c.year) + '</span>' : '') + '</div>' +
      '<div class="dt-plot">' + U.esc(it.plot || '') + '</div><div class="dt-crew"></div><div class="dt-btns"></div></div>' +
      '<div class="dt-rails"></div></div></div>';
    var bg = U.$('.dt-bg', el);
    bg.style.backgroundImage = it.backdrop || it.logo ? 'url("' + String(it.backdrop || it.logo).replace(/"/g, '%22') + '")' : '';
    var btns = U.$('.dt-btns', el);
    var b1 = h('<div class="hbtn primary focusable" data-autofocus>' + ICONS.icon('play') + ' ' + (series ? 'المواسم والحلقات' : prog && prog.pos > 60 ? 'كمّل من ' + U.dur(prog.pos) : 'شاهد الآن') + '</div>');
    Nav.make(b1, function () { primary(); });
    // A series already started: a first button that goes on from there (or with the next episode).
    var st = series ? History.seriesState(it.id) : null;
    if (st) {
      var nx = st.item.type === 'nextep';
      var bc = h('<div class="hbtn primary focusable">' + ICONS.icon('play') + ' ' + (nx ? 'الحلقة الجاية' : 'كمّل ' + U.esc(st.item.epLabel || '') + ' من ' + U.dur(st.pos)) + '</div>');
      Nav.make(bc, function () { var back = Nav.current(); History.resume(st.item, function () { if (isOpen()) Nav.focus(back); }); });
      btns.appendChild(bc);
      b1.classList.remove('primary');
      b1.removeAttribute('data-autofocus');
      bc.setAttribute('data-autofocus', '');
    }
    btns.appendChild(b1);
    var watch = h('<div class="hbtn focusable"></div>');
    var watchKey = it.type + ':' + it.id;
    function updateWatch() {
      watch.textContent = (Store.get('watchlist') || []).indexOf(watchKey) < 0 ? '+ قائمتي' : 'حذف من قائمتي';
    }
    Nav.make(watch, function () {
      var list = Store.get('watchlist') || [];
      var i = list.indexOf(watchKey);
      if (i < 0) list.unshift(watchKey); else list.splice(i, 1);
      Store.set('watchlist', list);
      updateWatch();
    });
    updateWatch();
    btns.appendChild(watch);
    var b2 = h('<div class="hbtn focusable dt-tr hidden">' + ICONS.icon('trailer') + ' الإعلان</div>');
    Nav.make(b2, function () { fullTrailer(); });
    btns.appendChild(b2);
    el.classList.remove('hidden');
    void el.offsetWidth;
    el.classList.add('show');
    var inner = U.$('.dt-inner', el);
    Nav.scroller(U.$('.dt-scroll', el), inner);
    Nav.focus(U.$('.dt-btns [data-autofocus]', el) || b1);
    Catalog.details(it).then(function (d) {
      if (item !== it) return;
      data = d;
      var extra = [d.year, d.genre, d.duration].filter(Boolean).map(function (x) { return '<span class="chip plain">' + U.esc(String(x).split(',').slice(0, 2).join('،')) + '</span>'; }).join('');
      U.$('.dt-meta', el).innerHTML = Ratings.chips(d.ratings, d.rating) + extra;
      if (d.plot) U.$('.dt-plot', el).textContent = d.plot;
      if (d.backdrop) bg.style.backgroundImage = 'url("' + String(d.backdrop).replace(/"/g, '%22') + '")';
      setCrew(d.director, d.cast);
      d.trailerKey = Trailer.keyOf(d.trailer);
      return tmdbExtra(it, d).then(function (x) {
        if (item !== it) return;
        if (x) {
          if (x.trailer) d.trailerKey = x.trailer;
          if (x.director) d.director = x.director;
          setCrew(d.director, d.cast);
        }
        if (d.trailerKey) { U.$('.dt-tr', el).classList.remove('hidden'); bgTrailer(d.trailerKey); }
        var rails = new Rails(U.$('.dt-rails', el), { inline: true });
        var cast = x && x.cast.length ? x.cast : String(d.cast || '').split(/\s*[,،]\s*/).filter(Boolean).slice(0, 12).map(function (n) { return { name: n, role: '', photo: '' }; });
        rails.add({ kind: 'cast', title: 'الأبطال', items: cast, render: castCard, onSelect: function (p) { Details.close(true); App.go('person', { id: p.id, name: p.name, photo: p.photo }); } });
        var simP = x && x.recs.length ? inLibrary(it, x.recs) : sameCategory(it);
        simP.then(function (sim) {
          if (item !== it || !sim.length) return;
          rails.add({ kind: 'media', title: series ? 'مسلسلات شبهه عندك' : 'أفلام شبهه عندك', items: sim, render: Cards.media, onSelect: function (s, i, c2) { open(s, backTo); } });
        });
      });
    });
  }

  function setCrew(director, cast) {
    var parts = [];
    if (director) parts.push('<b>إخراج:</b> ' + U.esc(director));
    if (cast) parts.push('<b>بطولة:</b> ' + U.esc(String(cast).split(/\s*[,،]\s*/).slice(0, 4).join('، ')));
    U.$('.dt-crew', el).innerHTML = parts.join('<span class="sep"></span>');
  }

  function bgTrailer(key) {
    clearTimeout(dwell);
    if (Store.get('trailers') === false) return;
    dwell = setTimeout(function () {
      if (!el || el.classList.contains('hidden') || Trailer.busy()) return;
      var box = U.$('.dt-trailer', el);
      box.innerHTML = '';
      box.appendChild(Trailer.frame(key, false));
      setTimeout(function () { box.classList.add('show'); el.classList.add('has-trailer'); }, 1800);
    }, 2500);
  }

  function fullTrailer() {
    if (!data || !data.trailerKey) return;
    full = true;
    var box = U.$('.dt-trailer', el);
    box.innerHTML = '';
    box.appendChild(Trailer.frame(data.trailerKey, true));
    box.classList.add('show');
    el.classList.add('full-trailer');
    U.toast('رجوع عشان تقفل الإعلان');
  }

  function primary() {
    var it = item;
    if (it.type === 'series') { close(true); App.go('series', { open: it }); return; }
    stopTrailer();
    Picks.note(it, data && data.genre);
    Player.play({ name: it.name, logo: it.logo, backdrop: (data && data.backdrop) || it.backdrop || '', key: 'vod:' + it.id, playUrl: IPTV.vodUrl(it), type: 'movie', cat: it.cat },
      { kind: 'vod', onClose: function () { if (isOpen()) { Nav.focus(U.$('.dt-btns .hbtn', el)); if (data && data.trailerKey) bgTrailer(data.trailerKey); } } });
  }

  function stopTrailer() {
    clearTimeout(dwell);
    if (!el) return;
    var box = U.$('.dt-trailer', el);
    if (box) { box.classList.remove('show'); box.innerHTML = ''; }
    el.classList.remove('has-trailer', 'full-trailer');
  }

  function close(quiet) {
    if (!el) return;
    stopTrailer();
    el.classList.remove('show');
    el.classList.add('hidden');
    el.innerHTML = '';
    item = null;
    if (!quiet && backTo && backTo.isConnected) Nav.focus(backTo); else if (!quiet) Nav.ensure();
  }

  function isOpen() { return !!el && !el.classList.contains('hidden'); }

  function back() {
    if (full) {
      full = false;
      stopTrailer();
      if (data && data.trailerKey) bgTrailer(data.trailerKey);
      return true;
    }
    close();
    return true;
  }

  return { open: open, close: close, isOpen: isOpen, back: back, inLibrary: inLibrary };
})();
