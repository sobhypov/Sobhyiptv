/*
 * Football matches from ESPN's public scoreboard feed (no key needed).
 * Times show in the TV's own clock and time zone.
 */
var Matches = (function () {
  var cache = {};   // ymd -> { at, list }
  var BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer/';

  function leagueName(id, fallback) {
    var l = LEAGUES.filter(function (x) { return x.id === id; })[0];
    return l ? l.name : (fallback || id);
  }

  function parse(leagueId, data) {
    var lg = (data.leagues && data.leagues[0]) || {};
    var logo = lg.logos && lg.logos[0] ? lg.logos[0].href : '';
    return (data.events || []).map(function (ev) {
      var comp = (ev.competitions && ev.competitions[0]) || {};
      var teams = comp.competitors || [];
      var home = teams.filter(function (t) { return t.homeAway === 'home'; })[0] || teams[0] || {};
      var away = teams.filter(function (t) { return t.homeAway === 'away'; })[0] || teams[1] || {};
      var st = (ev.status && ev.status.type) || {};
      var tv = (comp.broadcasts || []).map(function (b) { return (b.names || []).join(' / '); }).filter(Boolean).join(' · ');
      return {
        id: ev.id,
        league: leagueId,
        leagueName: leagueName(leagueId, lg.name),
        leagueLogo: logo,
        date: new Date(ev.date),
        state: st.state || 'pre',          // pre | in | post
        detail: st.shortDetail || st.detail || '',
        clock: ev.status ? ev.status.displayClock : '',
        completed: !!st.completed,
        home: { id: home.team && home.team.id, name: (home.team && (home.team.shortDisplayName || home.team.displayName)) || '', logo: home.team && home.team.logo, score: home.score },
        away: { id: away.team && away.team.id, name: (away.team && (away.team.shortDisplayName || away.team.displayName)) || '', logo: away.team && away.team.logo, score: away.score },
        venue: comp.venue ? comp.venue.fullName : '',
        tv: tv
      };
    });
  }

  function statusText(m) {
    if (m.state === 'pre') {
      if (/postpon/i.test(m.detail)) return 'اتأجلت';
      if (/cancel/i.test(m.detail)) return 'اتلغت';
      return U.time(m.date);
    }
    if (m.state === 'in') {
      if (/^HT|half/i.test(m.detail)) return 'استراحة';
      return 'مباشر ' + (m.clock || m.detail || '');
    }
    if (/pen/i.test(m.detail)) return 'انتهت (ترجيح)';
    if (/aet|extra/i.test(m.detail)) return 'انتهت (إضافي)';
    return 'انتهت';
  }

  /* Loads all chosen leagues for one day (date object, local). */
  function load(day, force, only) {
    var key = U.ymd(day) + (only ? ':' + only.join(',') : '');
    var c = cache[key];
    var maxAge = 60 * 1000;
    if (c && !force && Date.now() - c.at < maxAge) return Promise.resolve(c.list);
    var leagues = only || Store.get('leagues');
    if (!only && typeof Follow !== 'undefined') Follow.leagues().forEach(function (l) { if (leagues.indexOf(l) < 0) leagues.push(l); });
    // ESPN uses US dates; ask for the day before and after too, then keep matches on the local day.
    var prev = new Date(day.getTime() - 86400000), next = new Date(day.getTime() + 86400000);
    var range = U.ymd(prev) + '-' + U.ymd(next);
    var failed = 0;
    var reqs = leagues.map(function (id) {
      return Net.json(BASE + id + '/scoreboard?dates=' + range, 20000)
        .then(function (d) { return parse(id, d); })
        .catch(function () { failed++; return []; });
    });
    return Promise.all(reqs).then(function (lists) {
      if (leagues.length && failed === leagues.length) throw new Error('تعذّر الوصول لمصدر الماتشات');
      var seen = {};
      var all = [];
      lists.forEach(function (l) {
        l.forEach(function (m) {
          if (seen[m.id]) return;
          seen[m.id] = 1;
          if (U.ymd(m.date) === U.ymd(day)) all.push(m);
        });
      });
      var rank = { 'in': 0, 'pre': 1, 'post': 2 };
      all.sort(function (a, b) {
        var la = leagues.indexOf(a.league), lb = leagues.indexOf(b.league);
        if (la !== lb) return la - lb;
        if (rank[a.state] !== rank[b.state]) return rank[a.state] - rank[b.state];
        return a.date - b.date;
      });
      cache[key] = { at: Date.now(), list: all };
      return all;
    });
  }

  /* Most interesting matches for the home screen: live first, then the next ones. */
  function highlights(list, n) {
    var rank = { 'in': 0, 'pre': 1, 'post': 2 };
    return list.slice().sort(function (a, b) {
      if (rank[a.state] !== rank[b.state]) return rank[a.state] - rank[b.state];
      return a.state === 'post' ? b.date - a.date : a.date - b.date;
    }).slice(0, n || 6);
  }

  return { load: load, statusText: statusText, highlights: highlights };
})();
