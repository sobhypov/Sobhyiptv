/* Entry point of the SobhyIPTV background service when the app is installed on its own
   (Tizen web service). The service itself is the same file TizenBrew runs. */
'use strict';
var started = false;
module.exports.onStart = function () {
  if (started) return;
  started = true;
  try { require('./service.js'); } catch (e) { console.log('[sobhyiptv] service failed: ' + (e && e.message)); }
};
module.exports.onRequest = function () { module.exports.onStart(); };
module.exports.onExit = function () {};
