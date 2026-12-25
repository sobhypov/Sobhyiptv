/* Watch history: where each movie or episode stopped (resume), and the channels watched lately. */
var History = (function () {
  function progressMap() { return Store.get('progress') || {}; }

  function saveProgress(item, pos, dur) {
    if (!item || !item.key || !dur || dur < 120) return;
    var m = progressMap();
    var finished = pos > dur * 0.95;
    if (finished || pos < 30) { delete m[item.key]; }
    else {
      m[item.key] = { pos: Math.floor(pos), dur: Math.floor(dur), at: Date.now(),
        item: { key: item.key, name: item.name, logo: item.logo || '', playUrl: item.playUrl || '', backdrop: item.backdrop || '', type: item.type || 'movie', cat: item.cat || '',
          series: item.series || null, season: item.season || null, epIndex: item.epIndex != null ? item.epIndex : null, epLabel: item.epLabel || '' } };
    }
    // An episode watched to the end: the next one waits in "كمّل المشاهدة".
    if (item.series && item.type === 'episode') {
      var nk = 'next:' + item.series.id;
      if (finished) {
        m[nk] = { pos: 0, dur: 1, at: Date.now(), item: { key: nk, type: 'nextep', name: item.series.name, logo: item.series.logo || '', backdrop: item.series.backdrop || '',
          series: item.series, season: item.season, epIndex: (item.epIndex || 0) + 1, epLabel: 'الحلقة الجاية' } };
      } else if (pos >= 30) delete m[nk];
    }
    var keys = Object.keys(m).sort(function (a, b) { return m[b].at - m[a].at; });
    keys.slice(40).forEach(function (k) { delete m[k]; });
    Store.set('progress', m);
  }

  function getProgress(key) { var p = progressMap()[key]; return p || null; }

  function clearProgress(key) { var m = progressMap(); delete m[key]; Store.set('progress', m); }

  function continueList() {
    var m = progressMap();
    return Object.keys(m).map(function (k) { return m[k]; }).filter(function (p) { return p.item; }).sort(function (a, b) { return b.at - a.at; }).map(function (p) {
      var it = p.item; it.progress = p.pos / p.dur; it.pos = p.pos; it.dur = p.dur; return it;
    });
  }

  function addChannel(ch) {
    var list = (Store.get('recent') || []).filter(function (c) { return c.key !== ch.key; });
    list.unshift({ key: ch.key, name: ch.name, logo: ch.logo || '', url: ch.url || '', src: ch.src, streamId: ch.streamId || null, num: ch.num || null, group: ch.group || '', hasArchive: !!ch.hasArchive });
    Store.set('recent', list.slice(0, 20));
  }

  function recentChannels() { return Store.get('recent') || []; }

  /* Plays a "كمّل المشاهدة" item: a film or episode from where it stopped, or the next episode. */
  function resume(it, onClose) {
    if (it.type !== 'nextep') { Player.play(it, { kind: 'vod', onClose: onClose }); return; }
    U.loading(true);
    IPTV.seriesInfo(it.series.id).then(function (d) {
      var si = -1;
      d.seasons.forEach(function (s, i) { if (String(s.id) === String(it.season)) si = i; });
      if (si < 0) si = 0;
      var idx = it.epIndex || 0;
      if (d.seasons[si] && idx >= d.seasons[si].episodes.length) { si++; idx = 0; }
      var season = d.seasons[si];
      if (!season || !season.episodes[idx]) { clearProgress(it.key); U.toast('خلصت كل الحلقات المتاحة من ' + it.series.name); return; }
      clearProgress(it.key);
      Player.play(episodeItem(it.series, season, idx), { kind: 'vod', onClose: onClose });
    }, function (e) { U.toast(e.message); }).then(function () { U.loading(false); });
  }

  /* The item the player gets for one episode, carrying what "the next episode" needs. */
  function episodeItem(series, season, idx) {
    var ep = season.episodes[idx];
    return { name: series.name + ' - ' + ep.name, logo: ep.img || series.logo, key: 'ep:' + ep.id, playUrl: IPTV.episodeUrl(ep), type: 'episode',
      series: { id: series.id, name: series.name, logo: series.logo || '', backdrop: series.backdrop || '' }, season: season.id, epIndex: idx,
      epLabel: season.name + ' · ' + ep.name };
  }

  // Where a series stopped: the episode half watched, or the next one.
  function seriesState(seriesId) {
    var m = progressMap(), best = null;
    Object.keys(m).forEach(function (k) { var p = m[k]; if (p.item && p.item.series && String(p.item.series.id) === String(seriesId) && (!best || p.at > best.at)) best = p; });
    return best;
  }

  return { resume: resume, episodeItem: episodeItem, seriesState: seriesState, saveProgress: saveProgress, getProgress: getProgress, clearProgress: clearProgress, continueList: continueList, addChannel: addChannel, recentChannels: recentChannels };
})();
