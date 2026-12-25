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

  api.init = function () {
    return tfetch(PROXY + '/ping', 2500).then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.ok) api.proxy = PROXY;
    }).catch(function () { api.proxy = null; });
  };

  api.url = function (u, rewrite) {
    if (!api.proxy) return u;
    return api.proxy + '/proxy?' + (rewrite ? 'rw=1&' : '') + 'url=' + encodeURIComponent(u);
  };

  api.text = function (u, ms) {
    return tfetch(api.url(u), ms || 25000).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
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
