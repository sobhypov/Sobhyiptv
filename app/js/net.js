/*
 * Network helper. Inside TizenBrew the app runs from http://127.0.0.1:8081 and most sites do not
 * send CORS headers, so requests go through the app's own service on 127.0.0.1:8085.
 * When the service is missing (for example a packaged .wgt), requests go direct.
 */
var Net = (function () {
  var PROXY = 'http://127.0.0.1:8085';
  var api = { proxy: null };

  function tfetch(url, ms) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var t = setTimeout(function () {
        if (done) return;
        done = true;
        if (ctrl) ctrl.abort();
        reject(new Error('انتهت مهلة الاتصال'));
      }, ms || 20000);
      fetch(url, ctrl ? { signal: ctrl.signal, cache: 'no-store' } : { cache: 'no-store' }).then(function (r) {
        if (done) return;
        done = true; clearTimeout(t); resolve(r);
      }, function (e) {
        if (done) return;
        done = true; clearTimeout(t); reject(e);
      });
    });
  }

  /* TizenBrew starts the module's service at the same time as the page, and fetching it can take
     a while, so a missed first ping is normal: keep asking in the background and switch over
     as soon as it answers. */
  var listeners = [], tries = 0, pinging = false;
  api.status = { service: 'checking', version: '', since: 0, tries: 0 };
  function ping(ms) {
    return tfetch(PROXY + '/ping', ms || 2500).then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.ok) {
        var was = api.proxy;
        api.proxy = PROXY;
        api.status.service = 'on'; api.status.version = j.version || ''; api.status.since = api.status.since || Date.now();
        if (!was) listeners.forEach(function (fn) { try { fn(); } catch (e) { /* ignore */ } });
        return true;
      }
      throw new Error('bad ping');
    });
  }
  function loop() {
    if (api.proxy || pinging) return;
    pinging = true; tries++; api.status.tries = tries;
    ping(2500).then(function () { pinging = false; }, function () {
      pinging = false;
      api.status.service = tries < 20 ? 'checking' : 'off';
      setTimeout(loop, tries < 20 ? 2000 : 30000);
    });
  }
  api.onProxy = function (fn) { if (api.proxy) fn(); else listeners.push(fn); };
  api.init = function () {
    // Wait up to about 4 seconds for the service at start, then carry on and keep checking.
    return new Promise(function (resolve) {
      var done = false;
      function finish() { if (!done) { done = true; resolve(); } }
      api.onProxy(finish);
      loop();
      setTimeout(function () { if (!api.proxy) { pinging = false; } finish(); }, 4000);
      (function retryFast(n) { if (api.proxy || done || n > 3) return; setTimeout(function () { if (!api.proxy && !pinging) loop(); retryFast(n + 1); }, 1000); })(0);
    });
  };
  /* While the service is still starting, try direct first, then through the service. */

  api.url = function (u, rewrite) {
    if (!api.proxy) return u;
    return api.proxy + '/proxy?' + (rewrite ? 'rw=1&' : '') + 'url=' + encodeURIComponent(u);
  };

  function get(url, ms) {
    return tfetch(url, ms).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    });
  }
  api.text = function (u, ms) {
    ms = ms || 25000;
    if (api.proxy) {
      // Through the service; if it has stopped answering, fall back to a direct request.
      return get(api.url(u), ms).catch(function (e) {
        return get(u, ms).catch(function () { throw e; });
      });
    }
    return get(u, ms).catch(function (e) {
      // Direct failed (often a site without CORS headers): give the service one more chance.
      return ping(2000).then(function () { return get(api.url(u), ms); }, function () { throw e; });
    });
  };

  api.json = function (u, ms) {
    return api.text(u, ms).then(function (t) {
      try { return JSON.parse(t); } catch (e) { throw new Error('رد غير مفهوم من السيرفر'); }
    });
  };

  api.local = function (path) {
    if (!api.proxy) return Promise.reject(new Error('no service'));
    return tfetch(api.proxy + path, 5000).then(function (r) { return r.json(); });
  };

  return api;
})();
