/* League tables and top scorers (ESPN public data, no key). */
var Standings = (function () {
  var cache = {};
  var TABLE_LEAGUES = ['egy.1', 'eng.1', 'esp.1', 'uefa.champions', 'ita.1', 'ger.1', 'fra.1', 'ksa.1', 'uefa.europa', 'caf.conf'];
  function s365(league) { var l = LEAGUES.filter(function (x) { return x.id === league; })[0]; return l && l.s365; }

  function cached(k, maxAge, fn) {
    var c = cache[k];
    if (c && Date.now() - c.at < maxAge) return Promise.resolve(c.v);
    return fn().then(function (v) { cache[k] = { at: Date.now(), v: v }; return v; });
  }

  function stat(stats, abbr, name) {
    for (var i = 0; i < stats.length; i++) if (stats[i].abbreviation === abbr || stats[i].name === name) return stats[i].displayValue;
    return '';
  }

  function table(league) {
    if (s365(league)) return cached('t:' + league, 15 * 60000, function () { return S365.standings(s365(league)); });
    return cached('t:' + league, 15 * 60000, function () {
      return Net.json('https://site.api.espn.com/apis/v2/sports/soccer/' + league + '/standings', 20000).then(function (d) {
        var groups = (d.children && d.children.length ? d.children : [d]).map(function (c) {
          var entries = (c.standings && c.standings.entries) || [];
          var rows = entries.map(function (e) {
            var s = e.stats || [], t = e.team || {};
            var logo = t.logos && t.logos[0] ? t.logos[0].href : (t.logo || '');
            return { rank: Number(stat(s, 'R', 'rank')) || 0, id: t.id, name: t.shortDisplayName || t.displayName || t.name, logo: logo,
              gp: stat(s, 'GP', 'gamesPlayed'), w: stat(s, 'W', 'wins'), d: stat(s, 'D', 'ties'), l: stat(s, 'L', 'losses'),
              gf: stat(s, 'F', 'pointsFor'), ga: stat(s, 'A', 'pointsAgainst'), gd: stat(s, 'GD', 'pointDifferential'), pts: stat(s, 'P', 'points'),
              note: e.note ? (e.note.color || '') : '' };
          });
          rows.forEach(function (r, i) { if (!r.rank) r.rank = i + 1; });
          rows.sort(function (a, b) { return a.rank - b.rank; });
          return { name: c.name || c.abbreviation || '', rows: rows };
        }).filter(function (g) { return g.rows.length; });
        return groups;
      });
    });
  }

  function scorers365(comp) {
    return Net.json('https://webws.365scores.com/web/stats/?appTypeId=5&langId=27&timezoneName=Africa/Cairo&userCountryId=131&competitions=' + comp, 20000).then(function (d) {
      var tables = (d.stats && d.stats.athletesStats && d.stats.athletesStats.tables) || [];
      var t = tables.filter(function (x) { return x.id === 1; })[0] || tables[0] || {};
      return (t.rows || []).slice(0, 25).map(function (r, i) {
        var e = r.entity || {}, team = r.competitorId || e.competitorId || '';
        var g = (r.stats || []).filter(function (x) { return x.typeId === 1; })[0] || (r.stats || [])[0] || {};
        return { rank: i + 1, id: e.id, name: e.name || '', goals: Math.round(Number(g.value) || 0), matches: '',
          team: e.competitorName || '', teamLogo: team ? S365.logo(team, 1) : '',
          photo: e.id ? 'https://imagecache.365scores.com/image/upload/f_png,w_96,h_96,c_limit,q_auto:eco,d_Athletes:default.png/v1/Athletes/' + e.id : '' };
      });
    });
  }

  function scorers(league) {
    if (s365(league)) return cached('s:' + league, 30 * 60000, function () { return scorers365(s365(league)); });
    return cached('s:' + league, 30 * 60000, function () {
      return Net.json('https://site.api.espn.com/apis/site/v2/sports/soccer/' + league + '/statistics', 20000).then(function (d) {
        var g = (d.stats || []).filter(function (x) { return x.name === 'goalsLeaders'; })[0];
        return ((g && g.leaders) || []).slice(0, 25).map(function (x, i) {
          var a = x.athlete || {}, t = a.team || {};
          var m = /M(?:atches)?:\s*(\d+)/.exec(x.shortDisplayValue || x.displayValue || '');
          return { rank: i + 1, id: a.id, name: a.displayName || a.shortName || '', goals: Math.round(Number(x.value) || 0), matches: m ? m[1] : '',
            team: t.displayName || t.name || '', teamLogo: t.logos && t.logos[0] ? t.logos[0].href : '',
            photo: a.id ? 'https://a.espncdn.com/i/headshots/soccer/players/full/' + a.id + '.png' : '' };
        });
      });
    });
  }

  return { table: table, scorers: scorers, LEAGUES: TABLE_LEAGUES };
})();

Screens.tables = {
  title: 'جداول الدوريات', nav: 'الجداول', icon: 'table',
  mount: function (root) {
    var self = this;
    self.mode = self.mode || 'table';
    root.innerHTML = '';
    var wrap = h('<div class="cols tables">' +
      '<div class="col" style="width:380px"><div class="col-title"><span>الدوري</span></div><div class="tb-lg" style="flex:1;display:flex"></div></div>' +
      '<div class="col" style="flex:1"><div class="tabs tb-tabs"></div><div class="tb-head"></div><div class="tb-rows" style="flex:1;display:flex"></div></div></div>');
    root.appendChild(wrap);
    var lgEl = h('<div data-autofocus style="flex:1"></div>'); U.$('.tb-lg', wrap).appendChild(lgEl);
    var rowsEl = h('<div style="flex:1"></div>'); U.$('.tb-rows', wrap).appendChild(rowsEl);
    var head = U.$('.tb-head', wrap);
    var leagues = Standings.LEAGUES.map(function (id) { return LEAGUES.filter(function (l) { return l.id === id; })[0]; }).filter(Boolean);
    self.rows = new VList(rowsEl, { rowH: 76, render: function (r) { return self.mode === 'table' ? self.tableRow(r) : self.scorerRow(r); }, empty: 'جاري التحميل…', onSelect: function (r) {
      if (self.mode !== 'table' || r.group || !r.id) return;
      var on = Follow.toggleTeam({ id: r.id, name: r.name, logo: r.logo }, self.league.id);
      U.toast(on ? 'هنبهك قبل ماتشات ' + r.name + ' وهوريك الأجوان' : 'وقفت متابعة ' + r.name);
      self.rows.draw();
    } });
    self.lg = new VList(lgEl, { rowH: 70, render: function (l) { return '<span class="nm">' + U.esc(l.name) + '</span>'; }, focusDelay: 250,
      onFocusItem: function (l) { self.league = l; self.load(); }, onSelect: function () { Nav.focus(rowsEl); } });
    var tabs = U.$('.tb-tabs', wrap);
    [['table', 'الترتيب'], ['scorers', 'الهدافين']].forEach(function (t) {
      var el = h('<div class="tab' + (self.mode === t[0] ? ' active' : '') + '">' + t[1] + '</div>');
      Nav.make(el, function () { self.mode = t[0]; U.$$('.tab', tabs).forEach(function (x) { x.classList.toggle('active', x === el); }); self.load(); });
      tabs.appendChild(el);
    });
    self.head = head;
    self.lg.setItems(leagues, 0);
  },
  tableRow: function (r) {
    if (r.group) return '<span class="tb-group">' + U.esc(r.group) + '</span>';
    return '<span class="tb-rk' + (r.note ? '" style="box-shadow:inset 4px 0 0 #' + U.esc(r.note) : '') + '">' + r.rank + '</span>' +
      U.logo(r.logo, r.name, 'tb-lgo') + '<span class="tb-nm">' + U.esc(r.name) + (Follow.isTeam(r.id) ? ' <i class="fbell">' + ICONS.icon('bell') + '</i>' : '') + '</span>' +
      ['gp', 'w', 'd', 'l', 'gd'].map(function (k) { return '<span class="tb-c">' + U.esc(r[k]) + '</span>'; }).join('') + '<span class="tb-c tb-pts">' + U.esc(r.pts) + '</span>';
  },
  scorerRow: function (r) {
    return '<span class="tb-rk">' + r.rank + '</span><span class="tb-ph">' + U.logo(r.photo || r.teamLogo, r.name, 'tb-pic') + '</span>' +
      '<span class="tb-nm">' + U.esc(r.name) + '<small>' + U.logo(r.teamLogo, r.team, 'tb-mini') + U.esc(r.team) + '</small></span>' +
      '<span class="tb-c">' + U.esc(r.matches) + '</span><span class="tb-c tb-pts">' + r.goals + '</span>';
  },
  load: function () {
    var self = this, l = self.league;
    if (!l) return;
    self.head.innerHTML = self.mode === 'table'
      ? '<span class="tb-rk">#</span><span class="tb-nm">الفريق · OK للمتابعة</span><span class="tb-c">لعب</span><span class="tb-c">فاز</span><span class="tb-c">تعادل</span><span class="tb-c">خسر</span><span class="tb-c">الفارق</span><span class="tb-c tb-pts">نقط</span>'
      : '<span class="tb-rk">#</span><span class="tb-nm">اللاعب</span><span class="tb-c">ماتشات</span><span class="tb-c tb-pts">أجوان</span>';
    self.rows.opts.empty = 'جاري تحميل ' + l.name + '…';
    self.rows.setItems([]);
    var p = self.mode === 'table' ? Standings.table(l.id).then(function (groups) {
      var out = [];
      groups.forEach(function (g) { if (groups.length > 1) out.push({ group: g.name }); out = out.concat(g.rows); });
      return out;
    }) : Standings.scorers(l.id);
    p.then(function (rows) {
      if (self.league !== l) return;
      self.rows.opts.empty = 'مفيش بيانات للدوري ده دلوقتي.';
      self.rows.setItems(rows, 0);
    }, function () {
      if (self.league !== l) return;
      self.rows.opts.empty = 'تعذّر تحميل البيانات. اتأكد إن النت شغال.';
      self.rows.setItems([]);
    });
  }
};
