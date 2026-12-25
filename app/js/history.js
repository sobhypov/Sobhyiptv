/* Watch history: where each movie or episode stopped (resume), and the channels watched lately. */
var History = (function () {
  function progressMap() { return Store.get('progress') || {}; }

  function saveProgress(item, pos, dur) {
    if (!item || !item.key || !dur || dur < 120) return;
    var m = progressMap();
    if (pos > dur * 0.95 || pos < 30) { delete m[item.key]; }
    else {
      m[item.key] = { pos: Math.floor(pos), dur: Math.floor(dur), at: Date.now(),
        item: { key: item.key, name: item.name, logo: item.logo || '', playUrl: item.playUrl || '', backdrop: item.backdrop || '', type: item.type || 'movie', cat: item.cat || '' } };
    }
    var keys = Object.keys(m).sort(function (a, b) { return m[b].at - m[a].at; });
    keys.slice(40).forEach(function (k) { delete m[k]; });
    Store.set('progress', m);
  }

  function getProgress(key) { var p = progressMap()[key]; return p || null; }

  function clearProgress(key) { var m = progressMap(); delete m[key]; Store.set('progress', m); }

  function continueList() {
    var m = progressMap();
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.at - a.at; }).map(function (p) {
      var it = p.item; it.progress = p.pos / p.dur; it.pos = p.pos; it.dur = p.dur; return it;
    });
  }

  function addChannel(ch) {
    var list = (Store.get('recent') || []).filter(function (c) { return c.key !== ch.key; });
    list.unshift({ key: ch.key, name: ch.name, logo: ch.logo || '', url: ch.url || '', src: ch.src, streamId: ch.streamId || null, num: ch.num || null, group: ch.group || '', hasArchive: !!ch.hasArchive });
    Store.set('recent', list.slice(0, 20));
  }

  function recentChannels() { return Store.get('recent') || []; }

  return { saveProgress: saveProgress, getProgress: getProgress, clearProgress: clearProgress, continueList: continueList, addChannel: addChannel, recentChannels: recentChannels };
})();
