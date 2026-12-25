/*
 * Teams and matches the user follows: a heads-up before kickoff with the channel one press away,
 * and a small goal banner over whatever is playing. Data comes from the same ESPN feed as the matches screen.
 */
var Follow = (function () {
  var last = {};          // match id -> "away-home" score seen last
  var alerted = null;     // match ids already announced
  var pending = null;     // { league, at } while the user picks a channel after an alert
  var timer = null, ticks = 0;

  function data() { var d = Store.get('follow') || {}; d.teams = d.teams || []; d.matches = d.matches || []; return d; }
  function save(d) { Store.set('follow', d); }
  function any() { var d = data(); return d.teams.length || d.matches.length; }

  function isTeam(id) { return !!id && data().teams.some(function (t) { return String(t.id) === String(id); }); }
  function isMatch(id) { return data().matches.some(function (m) { return m.id === id; }); }

  function toggleTeam(team, league) {
    var d = data(), i = -1;
    d.teams.forEach(function (t, k) { if (String(t.id) === String(team.id)) i = k; });
    if (i >= 0) d.teams.splice(i, 1); else d.teams.push({ id: String(team.id), name: team.name, logo: team.logo || '', league: league });
    save(d);
    if (i < 0) start();
    return i < 0;
  }

  function toggleMatch(m) {
    var d = data(), i = -1;
    d.matches.forEach(function (x, k) { if (x.id === m.id) i = k; });
    if (i >= 0) d.matches.splice(i, 1); else d.matches.push({ id: m.id, league: m.league, at: m.date.getTime() });
    // Forget matches that ended long ago.
    d.matches = d.matches.filter(function (x) { return x.at > Date.now() - 2 * 86400000; });
    save(d);
    if (i < 0) start();
    return i < 0;
  }

  function leagues() {
    var d = data(), out = [];
    d.teams.concat(d.matches).forEach(function (x) { if (x.league && out.indexOf(x.league) < 0) out.push(x.league); });
    // A team from the Egyptian feed also plays in the cups there.
    if (d.teams.some(function (t) { return /^365:/.test(t.id); })) ['egy.1', 'egy.cup', 'egy.lcup', 'caf.conf'].forEach(function (l) { if (out.indexOf(l) < 0) out.push(l); });
    return out;
  }

  function involves(m) { return isMatch(m.id) || isTeam(m.home.id) || isTeam(m.away.id); }

  function alertedSet() {
    if (alerted) return alerted;
    try { alerted = JSON.parse(localStorage.getItem('lawhati_alerted') || '{}'); } catch (e) { alerted = {}; }
    return alerted;
  }
  function markAlerted(id) {
    var a = alertedSet(); a[id] = Date.now();
    Object.keys(a).forEach(function (k) { if (a[k] < Date.now() - 3 * 86400000) delete a[k]; });
    try { localStorage.setItem('lawhati_alerted', JSON.stringify(a)); } catch (e) { /* ignore */ }
  }

  function tick() {
    if (!any()) return;
    ticks++;
    var ls = leagues();
    var today = new Date();
    var days = [today];
    if (today.getHours() >= 22) days.push(new Date(today.getTime() + 86400000));
    Promise.all(days.map(function (d) { return Matches.load(d, true, ls).catch(function () { return []; }); })).then(function (lists) {
      var lead = Number(Store.get('alertLead')) || 15;
      [].concat.apply([], lists).forEach(function (m) {
        if (!involves(m)) return;
        var mins = (m.date - Date.now()) / 60000;
        if (m.state === 'pre' && mins <= lead && mins > -5 && !alertedSet()[m.id]) { markAlerted(m.id); showAlert(m, Math.max(0, Math.round(mins))); }
        var score = (m.away.score || 0) + '-' + (m.home.score || 0);
        if (m.state === 'in' && last[m.id] && last[m.id] !== score && !Store.get('hideScores') && Store.get('goalAlerts') !== false) showGoal(m, last[m.id], score);
        if (m.state !== 'pre') last[m.id] = score;
      });
    });
  }

  function start() {
    if (timer || !any()) return;
    tick();
    timer = setInterval(tick, 60000);
  }

  /* ---------- kickoff heads-up ---------- */
  var box = null, onKeyPrev = null, alertTimer = null, focusBack = null;
  function showAlert(m, mins) {
    if (Kids.active()) return;
    box = U.$('#match-alert');
    var fav = isTeam(m.home.id) ? m.home : isTeam(m.away.id) ? m.away : m.home;
    box.innerHTML = '<div class="ma-glow"></div><div class="ma-ic">' + ICONS.icon('bell') + '</div>' +
      '<div class="ma-body"><div class="ma-k">' + U.esc(mins ? 'ماتش ' + fav.name + ' بعد ' + mins + ' دقيقة' : 'ماتش ' + fav.name + ' بيبدأ دلوقتي') + '</div>' +
      '<div class="ma-teams">' + U.logo(m.home.logo, m.home.name, 'ma-lg') + '<span>' + U.esc(m.home.name) + '</span><b>' + U.esc(U.time(m.date)) + '</b><span>' + U.esc(m.away.name) + '</span>' + U.logo(m.away.logo, m.away.name, 'ma-lg') + '</div>' +
      '<div class="ma-l">' + U.esc(m.leagueName + (m.tv ? ' · ' + m.tv : '')) + '</div></div>' +
      '<div class="ma-acts"><div class="ma-b on" data-a="open">' + ICONS.icon('play') + ' افتح القناة</div><div class="ma-b" data-a="later">بعدين</div></div>';
    box._m = m;
    box.classList.remove('hidden');
    void box.offsetWidth;
    box.classList.add('show');
    clearTimeout(alertTimer);
    alertTimer = setTimeout(hideAlert, 60000);
  }
  function hideAlert() {
    if (!box) return;
    box.classList.remove('show');
    clearTimeout(alertTimer);
    setTimeout(function () { if (box && !box.classList.contains('show')) box.classList.add('hidden'); }, 400);
  }
  function alertOpen() { return box && box.classList.contains('show'); }
  /* Keys while the heads-up shows (it sits above everything, even the player). */
  function handleAlert(e) {
    var k = e.keyCode, btns = U.$$('.ma-b', box), i = btns.indexOf ? btns.indexOf(U.$('.ma-b.on', box)) : 0;
    if (k === KEY.LEFT || k === KEY.RIGHT) { btns.forEach(function (b) { b.classList.toggle('on'); }); return true; }
    if (k === KEY.ENTER) { var a = U.$('.ma-b.on', box).getAttribute('data-a'); var m = box._m; hideAlert(); if (a === 'open') openChannel(m); return true; }
    if (k === KEY.BACK || k === KEY.ESC || k === KEY.BACKSPACE) { hideAlert(); return true; }
    return false;
  }

  /* ---------- goal banner ---------- */
  var goalTimer = null;
  function showGoal(m, before, after) {
    if (Kids.active()) return;
    var b = before.split('-'), a = after.split('-');
    var homeScored = Number(a[1]) > Number(b[1]), awayScored = Number(a[0]) > Number(b[0]);
    if (!homeScored && !awayScored) return;
    var t = homeScored ? m.home : m.away;
    var g = U.$('#goal-banner');
    g.innerHTML = '<div class="gb-k">جوووون!</div>' + U.logo(t.logo, t.name, 'gb-lg') +
      '<div class="gb-txt"><div class="gb-t"><bdi>' + U.esc(t.name) + '</bdi> سجّل</div><div class="gb-s"><span>' + U.esc(m.home.name) + '</span><b>' + U.esc(a[0]) + ' - ' + U.esc(a[1]) + '</b><span>' + U.esc(m.away.name) + '</span>' + (m.clock ? '<i>' + U.esc(m.clock) + '</i>' : '') + '</div></div>';
    g.classList.remove('hidden');
    void g.offsetWidth;
    g.classList.add('show');
    clearTimeout(goalTimer);
    goalTimer = setTimeout(function () { g.classList.remove('show'); setTimeout(function () { g.classList.add('hidden'); }, 500); }, 9000);
  }

  /* ---------- the channel for a match ---------- */
  function minimal(ch) { return { key: ch.key, name: ch.name, logo: ch.logo || '', url: ch.url || '', src: ch.src, streamId: ch.streamId || null, num: ch.num || null, group: ch.group || '' }; }

  function openChannel(m) {
    var lc = Store.get('leagueChannel') || {};
    var saved = lc['t:' + m.home.id] || lc['t:' + m.away.id] || lc[m.league];
    if (saved) { Player.play(saved, { kind: 'live' }); return; }
    if (!IPTV.hasSub()) { App.go('matches'); return; }
    IPTV.loadLive().then(function (live) {
      var names = String(m.tv || '').split(/\s*(?:·|\/|,)\s*/).filter(function (x) { return x.length > 2; });
      var found = null;
      names.some(function (n) {
        var nq = Fuzzy.norm(n);
        var hit = Fuzzy.search(live.channels, n, function (c) { return c.name; }, 1)[0];
        if (hit && Fuzzy.score(nq, hit._n) >= 80) found = hit;
        return !!found;
      });
      if (found) { remember(m.league, found); Player.play(found, { kind: 'live' }); return; }
      pending = { league: m.league, at: Date.now() };
      App.go('search', { q: names[0] || 'sport', hint: 'اختار القناة اللي بتجيب الماتش، وهفتكرها المرة الجاية' });
    }, function () { App.go('live'); });
  }

  function remember(league, ch) {
    var lc = Store.get('leagueChannel') || {};
    lc[league] = minimal(ch);
    Store.set('leagueChannel', lc);
  }

  /* Called by the player: the first channel picked after a heads-up becomes that league's channel. */
  function notePlay(ch) {
    if (!pending || Date.now() - pending.at > 5 * 60000 || ch.src !== 'sub') return;
    remember(pending.league, ch);
    var name = (LEAGUES.filter(function (l) { return l.id === pending.league; })[0] || {}).name || 'الدوري ده';
    pending = null;
    setTimeout(function () { U.toast('هفتكر ' + ch.name + ' لماتشات ' + name); }, 1500);
  }

  /* Menu for one match on the matches screen. */
  function menu(m, onDone) {
    var acts = [];
    [m.home, m.away].forEach(function (t) {
      if (!t.id) return;
      acts.push({ label: (isTeam(t.id) ? 'بطّل متابعة ' : 'تابع ') + t.name, fn: function () { var on = toggleTeam(t, m.league); App.closeModal(); U.toast(on ? 'هنبهك قبل ماتشات ' + t.name + ' وهوريك الأجوان' : 'وقفت متابعة ' + t.name); if (onDone) onDone(); } });
    });
    if (m.state !== 'post') acts.push({ label: isMatch(m.id) ? 'بطّل متابعة الماتش ده' : 'نبهني للماتش ده بس', fn: function () { var on = toggleMatch(m); App.closeModal(); U.toast(on ? 'هنبهك قبل الماتش وهوريك الأجوان' : 'اتلغى التنبيه'); if (onDone) onDone(); } });
    if (m.state !== 'post' && IPTV.hasSub()) acts.push({ label: 'افتح القناة', primary: true, fn: function () { App.closeModal(); openChannel(m); } });
    if (/^\d+$/.test(m.id) && !Store.get('hideScores')) acts.push({ label: 'إحصائيات وتشكيل', fn: function () { App.closeModal(); TVTools.match(m); } });
    acts.push({ label: 'إغلاق', fn: App.closeModal });
    App.modal({ title: m.home.name + ' × ' + m.away.name, html: '<p class="muted">' + U.esc([m.leagueName, U.time(m.date), m.state === 'pre' && m.date > Date.now() ? 'باقي ' + Math.ceil((m.date-Date.now())/60000) + ' دقيقة' : '', m.venue, m.tv ? 'القنوات: ' + m.tv : ''].filter(Boolean).join(' · ')) + '</p>', actions: acts });
  }

  return { isTeam: isTeam, isMatch: isMatch, toggleTeam: toggleTeam, toggleMatch: toggleMatch, leagues: leagues, involves: involves, start: start, tick: tick,
    alertOpen: alertOpen, handleAlert: handleAlert, showAlert: showAlert, showGoal: showGoal, openChannel: openChannel, notePlay: notePlay, menu: menu, data: data, save: save };
})();
