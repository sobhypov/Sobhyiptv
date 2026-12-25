/*
 * Daily info for the home strip: prayer times (Aladhan, Egyptian authority method), weather (Open-Meteo),
 * gold and US dollar prices (gold-api.com and open.er-api.com). All free, no key. Each part is cached
 * on the TV and refreshed on its own schedule.
 */
var Daily = (function () {
  var KEY = 'lawhati_daily';
  var mem = null;
  var NAMES = [['Fajr', 'الفجر'], ['Sunrise', 'الشروق'], ['Dhuhr', 'الظهر'], ['Asr', 'العصر'], ['Maghrib', 'المغرب'], ['Isha', 'العشاء']];

  function cache() {
    if (mem) return mem;
    try { mem = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { mem = {}; }
    return mem;
  }
  function put(k, v) { var c = cache(); c[k] = { at: Date.now(), v: v }; try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) { /* ignore */ } }
  function fresh(k, maxAge, tag) { var c = cache()[k]; return c && Date.now() - c.at < maxAge && (!tag || c.v.tag === tag) ? c.v : null; }
  function stale(k) { var c = cache()[k]; return c ? c.v : null; }

  function city() { return Store.get('city'); }
  function cityTag() { var c = city(); return c.lat.toFixed(2) + ',' + c.lon.toFixed(2); }

  function prayer() {
    var today = U.ymd(new Date());
    var tag = cityTag() + ':' + today;
    var hit = fresh('prayer', 86400000, tag);
    if (hit) return Promise.resolve(hit);
    var c = city();
    var d = new Date();
    var url = 'https://api.aladhan.com/v1/timings/' + U.pad(d.getDate()) + '-' + U.pad(d.getMonth() + 1) + '-' + d.getFullYear() +
      '?latitude=' + c.lat + '&longitude=' + c.lon + '&method=5';
    return Net.json(url, 15000).then(function (j) {
      var t = j && j.data && j.data.timings;
      if (!t) throw new Error('no timings');
      var v = { tag: tag, times: NAMES.map(function (n) { return { id: n[0], name: n[1], hm: String(t[n[0]] || '').slice(0, 5) }; }) };
      put('prayer', v);
      return v;
    }).catch(function () { return stale('prayer'); });
  }

  /* Next prayer from now (Sunrise is shown but not counted as a prayer). */
  function nextPrayer(p) {
    if (!p) return null;
    var now = new Date();
    var list = p.times.filter(function (x) { return x.id !== 'Sunrise'; }).map(function (x) {
      var hm = x.hm.split(':');
      var d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number(hm[0]), Number(hm[1]));
      return { id: x.id, name: x.name, at: d };
    });
    var n = list.filter(function (x) { return x.at > now; })[0];
    if (!n) { n = list[0]; n = { id: n.id, name: n.name, at: new Date(n.at.getTime() + 86400000) }; }
    return n;
  }

  var WMO = [[[0], 'صافي', 'sun'], [[1, 2], 'غائم جزئياً', 'partly'], [[3], 'غائم', 'cloud'], [[45, 48], 'شبورة', 'fog'],
    [[51, 53, 55, 56, 57], 'رذاذ', 'rain'], [[61, 63, 65, 66, 67, 80, 81, 82], 'مطر', 'rain'], [[71, 73, 75, 77, 85, 86], 'تلج', 'snow'], [[95, 96, 99], 'عاصفة رعدية', 'storm']];
  function wmo(code) {
    for (var i = 0; i < WMO.length; i++) if (WMO[i][0].indexOf(code) >= 0) return { text: WMO[i][1], icon: WMO[i][2] };
    return { text: '', icon: 'cloud' };
  }

  function weather() {
    var tag = cityTag();
    var hit = fresh('weather', 30 * 60000, tag);
    if (hit) return Promise.resolve(hit);
    var c = city();
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + c.lat + '&longitude=' + c.lon +
      '&current=temperature_2m,weather_code,is_day,relative_humidity_2m,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1';
    return Net.json(url, 15000).then(function (j) {
      var cur = j.current || {};
      var w = wmo(Number(cur.weather_code));
      var v = { tag: tag, temp: Math.round(cur.temperature_2m), text: w.text, icon: (w.icon === 'sun' && cur.is_day === 0) ? 'moonw' : w.icon,
        max: j.daily ? Math.round(j.daily.temperature_2m_max[0]) : null, min: j.daily ? Math.round(j.daily.temperature_2m_min[0]) : null,
        hum: cur.relative_humidity_2m, wind: Math.round(cur.wind_speed_10m || 0) };
      put('weather', v);
      return v;
    }).catch(function () { return stale('weather'); });
  }

  function prices() {
    var hit = fresh('prices', 30 * 60000);
    if (hit) return Promise.resolve(hit);
    return Promise.all([
      Net.json('https://open.er-api.com/v6/latest/USD', 15000).catch(function () { return null; }),
      Net.json('https://api.gold-api.com/price/XAU', 15000).catch(function () { return null; })
    ]).then(function (r) {
      var egp = r[0] && r[0].rates ? Number(r[0].rates.EGP) : 0;
      var oz = r[1] ? Number(r[1].price) : 0;
      if (!egp && !oz) return stale('prices');
      var old = stale('prices') || {};
      var gram = oz && egp ? oz / 31.1035 * egp : 0;
      var v = { usd: egp || old.usd || 0, ounce: oz || old.ounce || 0, g24: gram || old.g24 || 0, g21: gram ? gram * 0.875 : old.g21 || 0, g18: gram ? gram * 0.75 : old.g18 || 0,
        usdPrev: old.usd && egp && old.usd !== egp ? old.usd : old.usdPrev || 0, g21Prev: old.g21 && gram && old.g21 !== gram * 0.875 ? old.g21 : old.g21Prev || 0 };
      put('prices', v);
      return v;
    });
  }

  function load() {
    return Promise.all([prayer(), weather(), prices().catch(function () { return null; })]).then(function (r) {
      return { city: city().name, prayer: r[0], next: nextPrayer(r[0]), weather: r[1], prices: r[2] };
    });
  }

  /* Looks a city up by name (Open-Meteo geocoding) and returns { name, lat, lon } or null. */
  function findCity(q) {
    var url = 'https://geocoding-api.open-meteo.com/v1/search?count=1&language=ar&name=' + encodeURIComponent(q);
    return Net.json(url, 15000).then(function (j) {
      var r = j && j.results && j.results[0];
      if (!r) return null;
      return { name: r.name + (r.country ? '، ' + r.country : ''), lat: r.latitude, lon: r.longitude };
    });
  }

  function money(n) { return n ? Math.round(n).toLocaleString('en-US') : '—'; }
  function countdown(at) {
    var m = Math.max(0, Math.round((at - Date.now()) / 60000));
    if (m < 60) return 'بعد ' + m + ' دقيقة';
    return 'بعد ' + Math.floor(m / 60) + ' س ' + (m % 60) + ' د';
  }

  return { load: load, prayer: prayer, weather: weather, prices: prices, nextPrayer: nextPrayer, findCity: findCity, money: money, countdown: countdown, wmo: wmo };
})();
