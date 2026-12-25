/*
 * IPTV sources: the user's own subscription (Xtream Codes login or M3U link) and the public
 * iptv-org lists. The app ships with no subscription, list or login of any paid service.
 */
var IPTV = (function () {
  var api = {
    live: null,          // { cats: [...], channels: [...] }
    info: null,          // Xtream user_info
    vodCats: null,
    seriesCats: null,
    free: {}             // free list id -> channels
  };

  function sub() { return Store.get('sub'); }

  function baseUrl(s) {
    var b = String(s.server || '').trim();
    if (!/^https?:\/\//i.test(b)) b = 'http://' + b;
    b = b.replace(/\/+$/, '').replace(/\/(player_api|get|xmltv)\.php.*$/i, '').replace(/\/c$/, '');
    return b;
  }

  function creds(s) {
    return 'username=' + encodeURIComponent(s.username) + '&password=' + encodeURIComponent(s.password);
  }

  function xapi(action, extra) {
    var s = sub();
    var u = baseUrl(s) + '/player_api.php?' + creds(s) + (action ? '&action=' + action : '') + (extra || '');
    return Net.json(u, 60000);
  }

  api.hasSub = function () { return !!sub(); };
  api.isXtream = function () { var s = sub(); return !!(s && s.type === 'xtream'); };

  api.reset = function () {
    api.live = null; api.info = null; api.vodCats = null; api.seriesCats = null;
  };

  /* Parses an M3U playlist into channels. */
  api.parseM3U = function (text, src) {
    var lines = String(text || '').split(/\r?\n/);
    var out = [];
    var cur = null;
    var re = /([\w-]+)="([^"]*)"/g;
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i].trim();
      if (!l) continue;
      if (l.indexOf('#EXTINF') === 0) {
        cur = { attrs: {} };
        var m;
        re.lastIndex = 0;
        while ((m = re.exec(l))) cur.attrs[m[1].toLowerCase()] = m[2];
        var lastQuote = l.lastIndexOf('"');
        var comma = l.indexOf(',', lastQuote >= 0 ? lastQuote : 0);
        cur.name = comma >= 0 ? l.slice(comma + 1).trim() : '';
      } else if (l.indexOf('#EXTGRP:') === 0) {
        if (cur && !cur.attrs['group-title']) cur.attrs['group-title'] = l.slice(8).trim();
      } else if (l.charAt(0) !== '#') {
        var c = cur || { attrs: {}, name: l };
        out.push({
          name: c.name || c.attrs['tvg-name'] || 'قناة',
          logo: c.attrs['tvg-logo'] || '',
          group: c.attrs['group-title'] || 'بدون تصنيف',
          tvgId: c.attrs['tvg-id'] || '',
          url: l,
          src: src
        });
        cur = null;
      }
    }
    if (Store.get('deduplicate')) {
      var seen = Object.create(null);
      out = out.filter(function (ch) {
        if (seen[ch.url]) return false;
        seen[ch.url] = true;
        return true;
      });
    }
    out.forEach(function (ch, idx) {
      ch.num = idx + 1;
      ch.key = src + ':' + ch.url;
    });
    return out;
  };

  function groupCats(channels) {
    var order = [];
    var map = {};
    channels.forEach(function (ch) {
      if (!map[ch.group]) { map[ch.group] = []; order.push(ch.group); }
      map[ch.group].push(ch);
    });
    var cats = [{ id: '__all', name: 'كل القنوات', count: channels.length }];
    order.forEach(function (g) { cats.push({ id: g, name: g, count: map[g].length }); });
    return { cats: cats, map: map };
  }

  /* Checks the login and returns account info (Xtream) or the channel count (M3U). */
  api.login = function () {
    var s = sub();
    if (!s) return Promise.reject(new Error('مفيش اشتراك محفوظ'));
    if (s.type === 'xtream') {
      return xapi('').then(function (d) {
        if (!d || !d.user_info || String(d.user_info.auth) === '0') throw new Error('بيانات الدخول مش مقبولة من السيرفر');
        api.info = d.user_info;
        api.serverInfo = d.server_info || {};
        return d.user_info;
      });
    }
    return api.loadLive(true).then(function (live) { return { m3uCount: live.channels.length }; });
  };

  api.liveExt = function () {
    var p = Store.get('player');
    if (p.liveFormat === 'ts') return 'ts';
    if (p.liveFormat === 'm3u8') return 'm3u8';
    return Player.hasAVPlay() ? 'ts' : 'm3u8';
  };

  api.liveUrl = function (streamId) {
    var s = sub();
    return baseUrl(s) + '/live/' + encodeURIComponent(s.username) + '/' + encodeURIComponent(s.password) + '/' + streamId + '.' + api.liveExt();
  };

  api.vodUrl = function (it) {
    var s = sub();
    return baseUrl(s) + '/movie/' + encodeURIComponent(s.username) + '/' + encodeURIComponent(s.password) + '/' + it.id + '.' + (it.ext || 'mp4');
  };

  api.episodeUrl = function (ep) {
    var s = sub();
    return baseUrl(s) + '/series/' + encodeURIComponent(s.username) + '/' + encodeURIComponent(s.password) + '/' + ep.id + '.' + (ep.ext || 'mp4');
  };

  /* Resolves a saved favorite or channel into a playable URL. */
  api.urlFor = function (ch) {
    if (ch.src === 'sub' && ch.streamId && api.isXtream()) return api.liveUrl(ch.streamId);
    return ch.url;
  };

  api.loadLive = function (force) {
    if (api.live && !force) return Promise.resolve(api.live);
    var s = sub();
    if (!s) return Promise.reject(new Error('مفيش اشتراك محفوظ'));
    if (s.type === 'xtream') {
      return Promise.all([xapi('get_live_categories'), xapi('get_live_streams')]).then(function (r) {
        var catsRaw = r[0] || [], streams = r[1] || [];
        var catName = {};
        catsRaw.forEach(function (c) { catName[c.category_id] = c.category_name; });
        var channels = streams.map(function (st, idx) {
          return {
            name: st.name || 'قناة',
            logo: st.stream_icon || '',
            group: catName[st.category_id] || 'بدون تصنيف',
            catId: String(st.category_id),
            streamId: st.stream_id,
            epg: st.epg_channel_id || '',
            num: st.num || idx + 1,
            hasArchive: !!Number(st.tv_archive),
            src: 'sub',
            key: 'sub:' + st.stream_id
          };
        });
        var g = groupCats(channels);
        // Keep the provider's category order.
        var ordered = [g.cats[0]];
        catsRaw.forEach(function (c) {
          var name = c.category_name;
          if (g.map[name]) ordered.push({ id: name, name: name, count: g.map[name].length });
        });
        g.cats.forEach(function (c) { if (ordered.indexOf(c) < 0 && !ordered.some(function (o) { return o.id === c.id; })) ordered.push(c); });
        api.live = { cats: ordered, map: g.map, channels: channels };
        if (typeof Logos !== 'undefined') Logos.fill(channels);
        return api.live;
      });
    }
    return Net.text(s.url, 90000).then(function (text) {
      var channels = api.parseM3U(text, 'sub');
      if (!channels.length) throw new Error('الرابط مفيهوش قنوات');
      var g = groupCats(channels);
      api.live = { cats: g.cats, map: g.map, channels: channels };
      if (typeof Logos !== 'undefined') Logos.fill(channels);
      return api.live;
    });
  };

  api.channelsIn = function (live, catId) {
    if (catId === '__all') return live.channels;
    return live.map[catId] || [];
  };

  api.loadFree = function (listId) {
    if (api.free[listId]) return Promise.resolve(api.free[listId]);
    var def = FREE_LISTS.filter(function (l) { return l.id === listId; })[0];
    if (!def) return Promise.reject(new Error('القائمة مش موجودة'));
    return Net.text(def.url, 60000).then(function (text) {
      var chs = api.parseM3U(text, 'free');
      api.free[listId] = chs;
      return chs;
    });
  };

  api.shortEpg = function (streamId) {
    if (!api.isXtream() || !streamId) return Promise.resolve([]);
    return xapi('get_short_epg', '&stream_id=' + streamId + '&limit=4').then(function (d) {
      var list = (d && d.epg_listings) || [];
      return list.map(function (e) {
        var start = e.start_timestamp ? new Date(Number(e.start_timestamp) * 1000) : new Date(String(e.start).replace(' ', 'T'));
        var end = e.stop_timestamp ? new Date(Number(e.stop_timestamp) * 1000) : new Date(String(e.end).replace(' ', 'T'));
        return { title: U.b64(e.title), desc: U.b64(e.description), start: start, end: end };
      });
    }).catch(function () { return []; });
  };

  /* Catch-up (Xtream "timeshift"): plays a past programme on channels that keep an archive. */
  api.catchupUrl = function (streamId, startRaw, minutes) {
    var s = sub();
    var m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/.exec(String(startRaw));
    var stamp = m ? m[1] + ':' + m[2] + '-' + m[3] : startRaw;
    return baseUrl(s) + '/timeshift/' + encodeURIComponent(s.username) + '/' + encodeURIComponent(s.password) + '/' + Math.max(1, Math.round(minutes)) + '/' + stamp + '/' + streamId + '.ts';
  };

  /* Programme guide for one channel, past and coming (past items can be replayed when archived). */
  api.fullEpg = function (streamId) {
    if (!api.isXtream() || !streamId) return Promise.resolve([]);
    return xapi('get_simple_data_table', '&stream_id=' + streamId).then(function (d) {
      var now = Date.now();
      return ((d && d.epg_listings) || []).map(function (e) {
        var start = e.start_timestamp ? new Date(Number(e.start_timestamp) * 1000) : new Date(String(e.start).replace(' ', 'T'));
        var end = e.stop_timestamp ? new Date(Number(e.stop_timestamp) * 1000) : new Date(String(e.end).replace(' ', 'T'));
        return { title: U.b64(e.title), desc: U.b64(e.description), start: start, end: end, startRaw: e.start, minutes: (end - start) / 60000,
          past: end.getTime() < now, now: start.getTime() <= now && end.getTime() >= now, archive: String(e.has_archive) === '1' };
      }).filter(function (e) { return e.end.getTime() > now - 3 * 86400000 && e.start.getTime() < now + 7 * 86400000; });
    }).catch(function () { return []; });
  };

  api.loadVodCats = function () {
    if (api.vodCats) return Promise.resolve(api.vodCats);
    return xapi('get_vod_categories').then(function (c) {
      api.vodCats = (c || []).map(function (x) { return { id: x.category_id, name: x.category_name }; });
      return api.vodCats;
    });
  };

  api.loadVod = function (catId) {
    return xapi('get_vod_streams', '&category_id=' + encodeURIComponent(catId)).then(function (list) {
      var out = (list || []).map(function (v) {
        return { id: v.stream_id, name: v.name, year: v.year || v.releaseDate, genre: v.genre, logo: v.stream_icon || '', ext: v.container_extension || 'mp4', rating: v.rating || '', added: Number(v.added) || 0, tmdb: v.tmdb || null, cat: catId };
      });
      // Newest first.
      out.sort(function (a, b) { return b.added - a.added; });
      return out;
    });
  };

  api.vodInfo = function (id) {
    return xapi('get_vod_info', '&vod_id=' + id).then(function (d) { return (d && d.info) || {}; }).catch(function () { return {}; });
  };

  api.loadSeriesCats = function () {
    if (api.seriesCats) return Promise.resolve(api.seriesCats);
    return xapi('get_series_categories').then(function (c) {
      api.seriesCats = (c || []).map(function (x) { return { id: x.category_id, name: x.category_name }; });
      return api.seriesCats;
    });
  };

  api.loadSeries = function (catId) {
    return xapi('get_series', '&category_id=' + encodeURIComponent(catId)).then(function (list) {
      var out = (list || []).map(function (s) {
        var bd = Array.isArray(s.backdrop_path) ? s.backdrop_path[0] : s.backdrop_path;
        return { id: s.series_id, name: s.name, logo: s.cover || '', plot: s.plot || '', rating: s.rating || '', year: s.releaseDate || s.release_date || '', backdrop: bd || '', genre: s.genre || '', tmdb: s.tmdb || null, added: Number(s.last_modified) || 0 };
      });
      // Newest (or most recently updated with a new episode) first.
      out.sort(function (a, b) { return b.added - a.added; });
      return out;
    });
  };

  api.seriesInfo = function (id) {
    return xapi('get_series_info', '&series_id=' + id).then(function (d) {
      var eps = (d && d.episodes) || {};
      var seasons = Object.keys(eps).sort(function (a, b) { return Number(a) - Number(b); }).map(function (k) {
        return {
          id: k,
          name: 'الموسم ' + k,
          episodes: (eps[k] || []).map(function (e) {
            return {
              id: e.id, ext: e.container_extension || 'mp4', num: e.episode_num,
              name: e.title || ('الحلقة ' + e.episode_num),
              plot: (e.info && e.info.plot) || '', img: (e.info && e.info.movie_image) || ''
            };
          })
        };
      });
      return { info: (d && d.info) || {}, seasons: seasons };
    });
  };

  return api;
})();
