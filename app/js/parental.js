/* Parental lock: adult categories stay hidden until the PIN is entered (once per app session). */
var Parental = (function () {
  var unlocked = false;
  var RE = /(adult|xxx|18\s*\+|\+\s*18|porn|erotic|للكبار|كبار فقط|\bsex)/i;

  function settings() { return Store.get('parental') || { on: true, pin: '0000' }; }
  function isAdult(name) { return RE.test(String(name || '')); }

  /* Returns the categories to show, plus one locked entry that stands for the hidden ones. */
  function filter(cats) {
    var s = settings();
    if (!s.on || unlocked) return cats;
    var hidden = 0;
    var out = cats.filter(function (c) { if (isAdult(c.name)) { hidden++; return false; } return true; });
    if (hidden) out.push({ id: '__locked', name: 'تصنيفات مقفولة (' + hidden + ')', locked: true });
    return out;
  }

  function ask(onOk) {
    var f = App.field('اكتب الرمز (الأصلي 0000، وتقدر تغيّره من الإعدادات)', '', 'password');
    f.input.setAttribute('inputmode', 'numeric');
    App.modal({
      title: 'التصنيفات دي مقفولة',
      body: [f.el],
      actions: [
        { label: 'فتح', primary: true, fn: function () {
          if (f.input.value.trim() === settings().pin) { unlocked = true; App.closeModal(); U.toast('اتفتحت لحد ما تقفل التطبيق'); onOk(); }
          else U.toast('الرمز غلط');
        } },
        { label: 'إلغاء', fn: function () { App.closeModal(); } }
      ],
      focus: f.el
    });
  }

  /* Asks for the PIN for something other than the hidden categories (leaving the kids profile). */
  function askPin(title, onOk) {
    var f = App.field('الرمز (الأصلي 0000)', '', 'password');
    f.input.setAttribute('inputmode', 'numeric');
    App.modal({ title: title, body: [f.el], focus: f.el, actions: [
      { label: 'تمام', primary: true, fn: function () { if (f.input.value.trim() === settings().pin) { App.closeModal(); onOk(); } else U.toast('الرمز غلط'); } },
      { label: 'إلغاء', fn: function () { App.closeModal(); } }] });
  }

  function lock() { unlocked = false; }
  function active() { return settings().on && !unlocked; }

  return { filter: filter, ask: ask, askPin: askPin, lock: lock, active: active, isAdult: isAdult, settings: settings };
})();
