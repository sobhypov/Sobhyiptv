/*
 * Football matches. Most leagues come from ESPN's public scoreboard feed; Egyptian competitions
 * (league, cup, African cups) come from 365Scores, which ESPN does not cover. No keys needed.
 * Times show in the TV's own clock and time zone.
 */
var S365 = (function () {
  var BASE = 'https://webws.365scores.com/web/';
  var Q = 'appTypeId=5&langId=27&timezoneName=Africa/Cairo&userCountryId=131';
  var cache = {};
  function logo(id, ver) {
    return 'https://imagecache.365scores.com/image/upload/f_png,w_96,h_96,c_limit,q_auto:eco,d_Competitors:default1.png/v' + (ver || 1) + '/Competitors/' + id;
  }
  function get(path, maxAge) {
    var c = cache[path];
    if (c && Date.now() - c.at < (maxAge || 60000)) return Promise.resolve(c.v);
    return Net.json(BASE + path + (path.indexOf('?') < 0 ? '?' : '&') + Q, 20000).then(function (v) { cache[path] = { at: Date.now(), v: v }; return v; });
  }
  function team(c) {
    c = c || {};
    return { id: '365:' + c.id, name: c.name || '', logo: c.id ? logo(c.id, c.imageVersion) : '', score: c.score >= 0 ? String(Math.round(c.score)) : '' };
  }
  function game(leagueId, leagueName, g) {
    var sg = g.statusGroup, txt = g.statusText || g.shortStatusText || '';
    var state = sg === 3 ? 'in' : sg === 4 ? 'post' : 'pre';
    if (/الغي|أجل|تأجل/.test(txt)) state = 'pre';
    return {
      id: '365:' + g.id, league: leagueId, leagueName: g.competitionDisplayName || leagueName, leagueLogo: '',
      date: new Date(g.startTime), state: state,
      detail: /الغي/.test(txt) ? 'cancelled' : /أجل|تأجل/.test(txt) ? 'postponed' : (state === 'in' && /استراحة|نهاية الشوط/.test(txt) ? 'HT' : txt),
      clock: g.gameTimeDisplay || (g.gameTime > 0 ? Math.round(g.gameTime) + "'" : ''), completed: sg === 4,
      home: team(g.homeCompetitor), away: team(g.awayCompetitor), venue: '', tv: ''
    };
  }
  /* All games of one competition around now: upcoming and recent. */
  function games(comp, leagueId, leagueName) {
    return Promise.all([
      get('games/fixtures/?competitions=' + comp).catch(function () { return {}; }),
      get('games/results/?competitions=' + comp).catch(function () { return {}; })
    ]).then(function (r) {
      var list = [].concat(r[0].games || [], r[1].games || []);
      if (!r[0].games && !r[1].games) throw new Error('365 failed');
      return list.map(function (g) { return game(leagueId, leagueName, g); });
    });
  }
  function teamGames(teamId) {
    var id = String(teamId).replace('365:', '');
    return Promise.all([
      get('games/fixtures/?competitors=' + id).catch(function () { return {}; }),
      get('games/results/?competitors=' + id).catch(function () { return {}; })
    ]).then(function (r) { return [].concat(r[0].games || [], r[1].games || []); });
  }
  function standings(comp) {
    return get('standings/?competitions=' + comp, 15 * 60000).then(function (d) {
      return (d.standings || []).map(function (st) {
        return {
          name: (d.standings.length > 1 ? (st.displayName || '') : ''),
          rows: (st.rows || []).map(function (r) {
            var c = r.competitor || {};
            return { rank: r.position, id: '365:' + c.id, name: c.name || '', logo: c.id ? logo(c.id, c.imageVersion) : '',
              gp: r.gamePlayed, w: r.gamesWon, d: r.gamesEven, l: r.gamesLost, gf: r['for'], ga: r.against,
              gd: (r['for'] || 0) - (r.against || 0), pts: Math.round(r.points || 0), note: '' };
          })
        };
      }).filter(function (g) { return g.rows.length; });
    });
  }
  return { games: games, game: game, teamGames: teamGames, standings: standings, logo: logo };
})();

var Matches = (function () {
  var cache = {};   // ymd -> { at, list }
  var BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer/';

  function leagueDef(id) { return LEAGUES.filter(function (x) { return x.id === id; })[0]; }
  /* Leagues the user picked, cleaned of ids the sources no longer offer. */
  function chosen() {
    var ls = (Store.get('leagues') || []).slice();
    var i = ls.indexOf('caf.champions');
    if (i >= 0) ls.splice(i, 1, 'caf.conf');
    if (ls.indexOf('egy.1') >= 0 && ls.indexOf('egy.cup') < 0) ls.splice(ls.indexOf('egy.1') + 1, 0, 'egy.cup');
    return ls.filter(function (id, k) { return leagueDef(id) && ls.indexOf(id) === k; });
  }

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
    var leagues = (only || chosen()).slice();
    if (!only && typeof Follow !== 'undefined') Follow.leagues().forEach(function (l) { if (leagues.indexOf(l) < 0 && leagueDef(l)) leagues.push(l); });
    // ESPN files matches under US dates and takes one day per request; a late kickoff in Cairo can sit
    // under the day before, so ask for both days and keep the matches on the local day.
    var prev = new Date(day.getTime() - 86400000);
    var failed = 0;
    var reqs = leagues.map(function (id) {
      var def = leagueDef(id) || {};
      if (def.s365) return S365.games(def.s365, id, def.name).catch(function () { failed++; return []; });
      return Promise.all([U.ymd(day), U.ymd(prev)].map(function (d) {
        return Net.json(BASE + id + '/scoreboard?dates=' + d, 20000).then(function (j) { return parse(id, j); });
      })).then(function (r) { return r[0].concat(r[1]); }, function () {
        return Net.json(BASE + id + '/scoreboard?dates=' + U.ymd(day), 20000).then(function (j) { return parse(id, j); });
      }).catch(function () { failed++; return []; });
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
