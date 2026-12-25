/* Explicit, per-viewer transfer between devices on one license.
 * Only provider IDs and positions leave the TV. Never upload a playlist,
 * account, stream URL, device registration, parental PIN or profile name.
 */
var ViewerBackup = (function () {
  function contentKey(k) { return /^(movie|series):\d+$/.test(k); }
  function progressKey(k) { return /^(vod|ep):\d+$/.test(k); }
  function snapshot() {
    var map = Store.get('progress') || {}, positions = {};
    Object.keys(map).filter(progressKey).forEach(function (k) {
      var p = map[k];
      if (p && p.pos > 0 && p.dur > p.pos) positions[k] = [+p.pos, +p.dur, +p.at];
    });
    return {
      version: 1,
      watch: Store.get('watchlist').filter(contentKey),
      positions: positions,
      channels: Store.get('favorites').filter(function (c) {
        return c.src === 'sub' && /^\d+$/.test(c.streamId);
      }).map(function (c) { return String(c.streamId); })
    };
  }
  function restore(data) {
    if (!data || data.version !== 1 || !Array.isArray(data.watch) || !Array.isArray(data.channels) ||
        !data.positions || typeof data.positions !== 'object') return Promise.reject(Error('empty'));
    return (data.channels.length ? IPTV.loadLive(false) : Promise.resolve({ channels: [] })).then(function (live) {
      var fav = Store.get('favorites'), seen = Object.create(null), index = Object.create(null);
      fav.forEach(function (c) { seen[c.key] = true; });
      live.channels.forEach(function (c) { index[c.streamId] = c; });
      data.channels.forEach(function (id) {
        var c = index[id];
        if (!c || seen[c.key] || (Parental.active() && Parental.isAdult(c.name + ' ' + c.group))) return;
        seen[c.key] = true;
        fav.push(c);
      });
      var watch = Store.get('watchlist');
      data.watch.forEach(function (k) {
        if (typeof k === 'string' && contentKey(k) && watch.indexOf(k) < 0) watch.push(k);
      });
      var map = Store.get('progress') || {};
      Object.keys(data.positions).filter(progressKey).forEach(function (k) {
        var a = data.positions[k];
        if (!Array.isArray(a) || a.length !== 3 || !a.every(function (v) { return typeof v === 'number' && isFinite(v); })) return;
        if (a[0] < 1 || a[1] <= a[0] || (map[k] && map[k].at >= a[2])) return;
        // Keep full local metadata if present. Otherwise resume by ID upon opening the title.
        var p = map[k] || { resumeOnly: true };
        p.pos = a[0]; p.dur = a[1]; p.at = a[2]; map[k] = p;
      });
      if (!Store.set('favorites', fav) || !Store.set('watchlist', watch) || !Store.set('progress', map)) throw Error('storage');
    });
  }
  function transfer(write) {
    if (!IPTV.isXtream()) return U.toast('النسخ متاح لاشتراكات Xtream');
    var viewer = Store.get('viewer') || 0;
    var question = write ? 'استبدال النسخة السحابية لهذا الملف؟ الأجهزة على نفس الترخيص تقدر تقرأ المفضلة وتقدم المشاهدة.' :
      'دمج المفضلة وقائمتي وتقدم المشاهدة؟ استخدم نفس مزود Xtream ونفس رقم الملف.';
    App.confirm(question, function () {
      U.loading(true);
      Cloud.viewerBackup(viewer, write ? snapshot() : null).then(function (data) {
        if ((Store.get('viewer') || 0) !== viewer || Cloud.state() !== 'ok') throw Error('changed');
        if (!data) throw Error('empty');
        if (!write) return restore(data);
      }).then(function () {
        U.loading(false);
        U.toast(write ? 'تم النسخ' : 'تم الدمج · افتح العنوان لاستكمال المشاهدة');
      }).catch(function (e) {
        U.loading(false);
        U.toast(e.message === 'empty' ? 'مفيش نسخة متاحة' : 'تعذر النسخ · راجع إعداد خدمة النسخ والاتصال');
      });
    });
  }
  return { transfer:transfer, snapshot:snapshot, restore:restore };
})();
