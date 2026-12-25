/* Standalone TV build. No TizenBrew, loopback proxy or background service. */
var Net = (function () {
  function text(url, ms) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', url);
      xhr.timeout = ms || 25000;
      xhr.onload = function () {
        if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.responseText);
        else reject(Error('HTTP ' + xhr.status));
      };
      xhr.onabort = xhr.onerror = function () { reject(Error('تعذر الاتصال المباشر. راجع الرابط ودعم السيرفر لاتصالات التلفزيون.')); };
      xhr.ontimeout = function () { reject(Error('انتهت مهلة الاتصال')); };
      xhr.send();
    });
  }
  return {
    proxy: null, status: {service:'direct'}, tb: {status:'standalone'},
    init: function () { return Promise.resolve(); },
    kickService: function () {}, onProxy: function () {},
    local: function () { return Promise.reject(Error('الاتصال المباشر فقط')); },
    url: function (u) { return u; }, media: function () { return ''; },
    text: text, json: function (u, ms) {
      return text(u, ms).then(function (data) {
        try { return JSON.parse(data); } catch (err) { throw Error('رد غير مفهوم من السيرفر'); }
      });
    }
  };
})();
