/* Real channel logos. The provider sends none, so look the channel names up in iptv-org's open
   logo database (through the app's service, which keeps the big list for a day). Found logos are
   kept on the TV, and channels without one keep their name badge. */
var Logos = (function () {
  var KEY = 'sobhy_logos2'; // new name: drops 'not found' marks saved while the list couldn't be read
  try { localStorage.removeItem('sobhy_logos'); } catch (e) { /* ignore */ }
  var map = {};
  try { map = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { map = {}; }
  var asked = {};
  var stats = { found: 0, asked: 0, error: '' };

  function get(name) { var u = map[name]; return u && u !== '-' ? u : ''; }

  function save() { try { localStorage.setItem(KEY, JSON.stringify(map)); } catch (e) { /* full: keep in memory */ } }

  // Put a newly found logo into badges already on screen.
  function paint() {
    U.$$('.chl.off[data-n]').forEach(function (sp) {
      var u = get(sp.getAttribute('data-n'));
      if (!u) return;
      var img = document.createElement('img');
      img.alt = '';
      img.onload = function () { sp.classList.remove('off'); };
      img.onerror = function () { if (img.parentNode) img.parentNode.removeChild(img); };
      img.src = u;
      sp.insertBefore(img, sp.firstChild);
    });
  }

  function apply(channels) {
    channels.forEach(function (c) { if (!c.logo && get(c.name)) c.logo = get(c.name); });
  }

  function fill(channels) {
    apply(channels);
    var names = [];
    channels.forEach(function (c) { if (!c.logo && !(c.name in map) && !asked[c.name]) { asked[c.name] = 1; names.push(c.name); } });
    if (!names.length) return;
    Net.onProxy(function () {
      var batches = [];
      for (var i = 0; i < names.length; i += 120) batches.push(names.slice(i, i + 120));
      (function next() {
        var b = batches.shift();
        if (!b) { save(); apply(channels); paint(); return; }
        // The first request waits while the service reads the logo list, so give it time.
        Net.local('/logos?n=' + encodeURIComponent(b.join('|')), 90000).then(function (found) {
          if (!found || found._ok !== true) throw new Error((found && found._error) || 'list not ready');
          b.forEach(function (n) { map[n] = found[n] || '-'; });
          stats.found += b.filter(function (n) { return found[n]; }).length; stats.asked += b.length;
          next();
        }).catch(function (e) {
          stats.error = String(e && e.message || e);
          b.forEach(function (n) { delete asked[n]; });
          batches.forEach(function (x) { x.forEach(function (n) { delete asked[n]; }); });
          save(); apply(channels); paint();
          // Try again in a minute.
          setTimeout(function () { fill(channels); }, 60000);
        });
      })();
    });
  }

  function count() { var n = 0; Object.keys(map).forEach(function (k) { if (map[k] && map[k] !== '-') n++; }); return n; }
  return { get: get, fill: fill, paint: paint, stats: stats, count: count };
})();
