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
      // After a few missed pings, ask TizenBrew to start the service, and again now and then.
      if (tries === 3 || tries === 12 || (tries > 20 && tries % 6 === 0)) api.kickService();
      setTimeout(loop, tries < 20 ? 2000 : 30000);
    });
  }
  /* TizenBrew starts a module's service when the module is opened, but the message can get lost
     when the page changes straight away. So ask TizenBrew ourselves, over its own local socket,
     to start (or restart) this module's service, and read back whether it crashed. */
  api.tb = { asked: 0, status: '', crashed: null };
  function moduleName() {
    var m = /^\/module\/([^\/]+)\//.exec(location.pathname || '');
    return m ? decodeURIComponent(m[1]) : '';
  }
  api.kickService = function () {
    var name = moduleName();
    if (!name || typeof WebSocket === 'undefined') { api.tb.status = 'not under TizenBrew'; return; }
    api.tb.asked++;
    try {
      var ws = new WebSocket('ws://127.0.0.1:8081');
      var closeLater = setTimeout(function () { try { ws.close(); } catch (e) { /* ignore */ } }, 8000);
      ws.onopen = function () {
        try {
          ws.send(JSON.stringify({ type: 6, payload: { fullName: name, name: name.split('/').pop(), serviceFile: 'service/service.js', packageType: 'app' } }));
          setTimeout(function () { try { ws.send(JSON.stringify({ type: 7 })); } catch (e) { /* ignore */ } }, 2500);
        } catch (e) { /* ignore */ }
      };
      ws.onmessage = function (ev) {
        try {
          var m = JSON.parse(ev.data);
          if (m && m.type === 7 && Array.isArray(m.payload)) {
            var mine = m.payload.filter(function (x) { return x && x.name === name; })[0];
            api.tb.status = mine ? (mine.hasCrashed ? 'crashed' : 'started') : 'not started';
            api.tb.crashed = mine ? !!mine.hasCrashed : null;
            api.tb.error = mine && mine.error ? JSON.stringify(mine.error).slice(0, 160) : '';
            clearTimeout(closeLater);
            try { ws.close(); } catch (e) { /* ignore */ }
          }
        } catch (e) { /* ignore */ }
      };
      ws.onerror = function () { api.tb.status = 'socket error'; };
    } catch (e) { api.tb.status = 'socket failed'; }
  };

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

  api.media = function (u) { return api.proxy ? api.proxy + '/media?url=' + encodeURIComponent(u) : ''; };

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
