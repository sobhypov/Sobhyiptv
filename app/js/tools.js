/* Optional TV features. Existing subscriptions and activation stay device-wide. */
var TVTools = (function () {
  function form(title, fields, save) {
    App.modal({ title: title, focus: fields[0].el, body: fields.map(function (x) { return x.el; }),
      actions: [{ label: 'حفظ', primary: true, fn: function () {
        var error = save.apply(null, fields.map(function (x) { return x.input.value.trim(); }));
        if (error) return U.toast(error);
        App.closeModal();
        Screens.settings.build();
      } }, { label: 'إلغاء', fn: App.closeModal }] });
  }
  function settings(s) {
    var section = s.section('ملفات المشاهدة');
    function row(title, value, fn) { return s.row(section, title, value, fn); }
    function toggle(title, key) {
      row(title, Store.get(key) ? 'شغال' : 'مقفول', function () {
        Store.set(key, !Store.get(key));
        if (key === 'deduplicate') IPTV.reset();
        s.build();
      });
    }
    var names = Store.get('viewerNames') || ['البيت', 'مشاهد ٢', 'مشاهد ٣', 'مشاهد ٤'];
    var viewer = Store.get('viewer') || 0;
    row('مين بيتفرج؟', names[viewer], function () {
      App.modal({ title: 'سجل ومفضلة لكل شخص · الاشتراكات مشتركة', actions: names.map(function (n, i) {
        return { label: n, primary: i === viewer, fn: function () {
          App.closeModal();
          if (i !== viewer) { Store.set('viewer', i); location.reload(); }
        } };
      }) });
    });
    row('تعديل اسم المشاهد', names[viewer], function () {
      form('اسم المشاهد', [App.field('الاسم', names[viewer])], function (v) {
        if (!v || v.length > 18) return 'اكتب من حرف إلى 18 حرف';
        names[viewer] = v;
        Store.set('viewerNames', names);
      });
    });
    if (window.SOBHY_CLOUD && window.SOBHY_CLOUD.viewerBackup === true) {
      row('نسخ ملف المشاهدة للسحابة', 'Xtream', function () { ViewerBackup.transfer(true); });
      row('دمج النسخة السحابية', 'Xtream', function () { ViewerBackup.transfer(false); });
    }
    section = s.section('التشغيل والاتصال');
    row('فحص الاتصال والاشتراك', 'اختبار', diagnose);
    row('سرعة التنزيل التقريبية', 'Cloudflare · ٢ م.ب', speed);
    toggle('دمج الروابط المتكررة عند تحميل M3U', 'deduplicate');
    row('حجم ترجمة سامسونج النصية', Store.get('subtitleSize'), function () {
      Store.set('subtitleSize', {30:38,38:48,48:58,58:30}[Store.get('subtitleSize')] || 38);
      s.build();
    });
    section = s.section('تنبيهات الماتشات والنتائج');
    toggle('إخفاء النتائج وتنبيهات الأهداف', 'hideScores');
    section = s.section('دليل البرامج والمفضلة');
    row('دليل خارجي لقنوات M3U', 'XMLTV', function () {
      form('دليل أسبوعي حسب المصدر', [App.field('رابط XML غير مضغوط · اتركه فارغ للمسح', Store.get('xmltv'), 'url')], function (v) {
        if (v && !/^https?:\/\//i.test(v)) return 'راجع الرابط';
        Store.set('xmltv', v);
      });
    });
    row('دليل قنوات المفضلة', 'Xtream · XMLTV', function () { guide(0); });
    row('ترتيب القنوات المفضلة', 'نقل لأول القائمة', function () {
      var fav = Store.get('favorites');
      if (!fav.length) return U.toast('ضيف قنوات الأول');
      form('نقل قناة لأول المفضلة', [App.field('ترتيبها الحالي من 1 إلى ' + fav.length, '')], function (v) {
        if (!(+v >= 1 && +v <= fav.length && +v === Math.floor(+v))) return 'راجع ترتيب القناة';
        fav.unshift(fav.splice(+v - 1, 1)[0]);
        Store.set('favorites', fav);
      });
    });
    [2,4].forEach(function (n) {
      row(n === 2 ? 'مشاهدة قناتين' : 'مشاهدة أربع قنوات', 'تجريبي · من المفضلة', function () { multi(n); });
    });
    row('فلترة الأفلام والمسلسلات', 'السنة والتقييم والنوع', function () {
      var f = Store.get('mediaFilter') || {};
      form('سيب الخانات فاضية لإلغاء الفلاتر', [App.field('من سنة', f.year), App.field('أقل تقييم', f.rating),
        App.field('النوع أو كلمة في الاسم', f.genre)], function (year, rating, genre) {
        if ((year && !/^\d{4}$/.test(year)) || !(+rating >= 0 && +rating <= 10)) return 'راجع السنة والتقييم';
        Store.set('mediaFilter', year || rating || genre ? { year: year, rating: rating, genre: genre } : null);
      });
    });
  }
  function report(title) {
    var body = h('<div style="font-size:23px;line-height:1.55;white-space:pre-line">جاري التحميل…</div>');
    App.modal({ title: title, body: [body], actions: [{ label: 'إغلاق', fn: App.closeModal }] });
    return body;
  }
  function diagnose() {
    var body = report('فحص الاتصال'), start = Date.now();
    function timed(p, label) {
      return p.then(function () { return label + ' · ' + (Date.now()-start) + ' مللي ثانية'; },
        function () { return label + ' · تعذر الاتصال أو رفض الطلب'; });
    }
    Promise.all([window.__SOBHY_STORE ? 'اتصال مباشر بدون خدمة محلية' : timed(Net.local('/ping', 4000).then(function (r) { if (!r.ok) throw Error(); }), 'الخدمة المحلية'),
      IPTV.hasSub() ? timed(IPTV.login().then(function (r) {
        if (r.m3uCount === 0 || (r.status && r.status !== 'Active')) throw Error();
      }), 'الاشتراك') : 'مفيش اشتراك محفوظ'
    ]).then(function (lines) { body.textContent = lines.join('\n') + '\nالتفعيل · ' + Cloud.state(); });
  }
  function speed() {
    var body = report('سرعة التنزيل من Cloudflare'), x = new XMLHttpRequest();
    x.open('GET', 'https://speed.cloudflare.com/__down?bytes=2000000&t=' + Date.now());
    x.responseType = 'arraybuffer';
    x.timeout = 20000;
    var start = Date.now();
    x.onerror = x.ontimeout = function () { body.textContent = 'تعذر القياس. راجع اتصال الإنترنت.'; };
    x.onload = function () {
      if (x.status !== 200 || !x.response || x.response.byteLength !== 2000000) return x.onerror();
      var rate = 16000 / Math.max(Date.now()-start, 1);
      body.textContent = rate.toFixed(1) + ' ميجابت/ثانية · جرّب ' + (rate >= 25 ? '4K' : rate >= 8 ? 'Full HD' : rate >= 5 ? 'HD' : 'SD');
    };
    x.send();
  }
  function match(m) {
    var body = report(m.home.name + ' × ' + m.away.name);
    Net.json('https://site.api.espn.com/apis/site/v2/sports/soccer/' + encodeURIComponent(m.league) + '/summary?event=' + encodeURIComponent(m.id), 12000).then(function (data) {
      var lines = [], labels = { possessionPct:'الاستحواذ', totalShots:'التسديدات', shotsOnTarget:'على المرمى', wonCorners:'ركنيات', foulsCommitted:'الأخطاء', yellowCards:'إنذارات', redCards:'طرد' };
      ((data.boxscore || {}).teams || []).slice(0,2).forEach(function (t) {
        var stats = (t.statistics || []).filter(function (x) { return labels[x.name]; });
        if (stats.length) lines.push(t.team.displayName + ' · ' + stats.map(function (x) { return labels[x.name] + ' ' + x.displayValue; }).join(' · '));
      });
      (data.rosters || []).slice(0,2).forEach(function (r) {
        var players = (r.roster || []).filter(function (x) { return x.starter && x.athlete; });
        if (players.length) lines.push(r.team.displayName + ' ' + (r.formation || '') + '\n' +
          players.map(function (x) { return x.athlete.shortName || x.athlete.displayName; }).join('، '));
      });
      body.textContent = lines.join('\n\n') || 'المصدر لسه موفرش التفاصيل';
    }).catch(function () { body.textContent = 'تعذر تحميل التفاصيل من ESPN'; });
  }
  function remind(ch, e) {
    var list = Store.get('reminders');
    var keep = list.filter(function (r) { return r.at !== +e.start || r.channel !== ch.name; });
    var add = keep.length === list.length;
    if (add) keep.push({ at: +e.start, channel: ch.name, title: e.title });
    Store.set('reminders', keep);
    U.toast(add ? 'هنفكّرك قبلها بدقيقة والتطبيق مفتوح' : 'اتلغى التذكير');
  }
  function notify() {
    if (typeof Cloud === 'undefined' || Cloud.state() !== 'ok' || Kids.active() || document.hidden) return;
    var now = Date.now(), list = Store.get('reminders'), due = [];
    var keep = list.filter(function (r) {
      if (r.at > now + 60000) return true;
      if (r.at > now - 60000) due.push(r.channel + ' · ' + r.title);
      return false;
    });
    if (keep.length !== list.length) Store.set('reminders', keep);
    if (due.length) U.toast(due.join(' / '));
  }
  setInterval(notify, 15000);
  function time(date) {
    return (date.toDateString() === new Date().toDateString() ? '' : date.getDate() + '/' + (date.getMonth()+1) + ' ') + U.time(date);
  }
  function timestamp(value) {
    var m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?(?:\s*([+-])(\d\d)(\d\d)|\s*Z)?$/.exec(value || '');
    if (!m) return NaN;
    var offset = m[7] ? (Number(m[8]) * 60 + Number(m[9])) * (m[7] === '-' ? -1 : 1) : 0;
    return Date.UTC(+m[1], +m[2]-1, +m[3], +m[4], +m[5] - offset, +(m[6] || 0));
  }
  var cached, source, until;
  function parse(text) {
    if (text.length > 6000000 || /<!ENTITY/i.test(text)) throw Error('Unsupported XMLTV');
    var doc = new DOMParser().parseFromString(text, 'application/xml');
    if (!doc.documentElement || doc.documentElement.nodeName !== 'tv') throw Error('Invalid XMLTV');
    var rows = doc.getElementsByTagName('programme'), index = Object.create(null), now = Date.now();
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i], id = row.getAttribute('channel'), title = row.getElementsByTagName('title')[0];
      var start = timestamp(row.getAttribute('start')), end = timestamp(row.getAttribute('stop'));
      if (!id || !title || !(end > start && end > now && start < now + 7*86400000)) continue;
      (index[id] || (index[id] = [])).push({ start: new Date(start), end: new Date(end), title: title.textContent });
    }
    return index;
  }
  function xml(id) {
    var url = Store.get('xmltv');
    if (!url || !id) return Promise.resolve([]);
    if (source !== url || Date.now() >= until) {
      source = url;
      until = Date.now() + 1800000;
      cached = Net.text(url, 30000).then(parse).catch(function () {
        if (source === url) until = Date.now() + 60000;
        U.toast('تعذر تحميل XMLTV · استخدم XML غير مضغوط بحجم صغير');
        return Object.create(null);
      });
    }
    return cached.then(function (index) {
      var now = Date.now();
      return (index[id] || []).filter(function (e) { return e.end > now; })
        .sort(function (a,b) { return a.start - b.start; })
        .map(function (e) { return { title: e.title, start: e.start, end: e.end, now: e.start <= now, past: false }; });
    });
  }
  function favorites() {
    return Store.get('favorites').filter(function (c) {
      return Cloud.allowed(c.src === 'free' ? 'free' : 'live') &&
        (!Parental.active() || !Parental.isAdult(c.name + ' ' + (c.group || ''))) && IPTV.urlFor(c);
    });
  }
  function guide(offset) {
    var channels = favorites().filter(function (c) { return (c.tvgId && Store.get('xmltv')) || (c.streamId && c.src === 'sub' && IPTV.isXtream()); });
    if (!channels.length) return U.toast('ضيف قنوات بدليل برامج للمفضلة الأول');
    var grid = h('<div></div>'), actions = [];
    function page(i) { App.closeModal(); guide(i); }
    if (offset) actions.push({ label: 'السابق', fn: function () { page(offset - 4); } });
    if (offset + 4 < channels.length) actions.push({ label: 'التالي', fn: function () { page(offset + 4); } });
    actions.push({ label: 'إغلاق', fn: App.closeModal });
    App.modal({ wide: true, title: 'المفضلة · اختار برنامج قادم للتذكير', body: [grid], actions: actions });
    channels.slice(offset, offset+4).forEach(function (ch) {
      var line = h('<div style="display:flex;align-items:center;margin:14px 0"></div>');
      grid.appendChild(line);
      var live = h('<div class="row btn" style="flex:1"></div>');
      live.textContent = ch.name;
      line.appendChild(live);
      function play() { App.closeModal(); Player.play(ch, { kind: 'live' }); }
      Nav.make(live, play);
      (ch.tvgId && Store.get('xmltv') ? xml(ch.tvgId) : IPTV.shortEpg(ch.streamId)).then(function (items) {
        if (!line.isConnected) return;
        if (!items.length) line.appendChild(h('<div class="hint">الدليل غير متاح</div>'));
        items.slice(0,3).forEach(function (e) {
          var cell = h('<div class="row" style="flex:1;margin:5px;overflow:hidden"></div>');
          cell.textContent = time(e.start) + ' · ' + e.title;
          line.appendChild(cell);
          Nav.make(cell, function () { if (+e.start > Date.now()) remind(ch,e); else play(); });
        });
      });
    });
    Nav.focus(grid.querySelector('.row'));
  }
  function multi(count) {
    var channels = favorites().slice(0,count);
    if (channels.length !== count) return U.toast('ضيف قنوات أكتر للمفضلة الأول');
    App.confirm('تأكد إن الاشتراك والجهاز يسمحوا بعدد اتصالات متزامنة ' + count + ' · نبدأ؟', function () {
      var grid = h('<div style="display:flex;flex-wrap:wrap"></div>');
      var videos = channels.map(function (ch) {
        var tile = h('<div style="width:50%;box-sizing:border-box;padding:5px"><video playsinline style="width:100%;height:29vh;background:black"></video><div></div></div>');
        grid.appendChild(tile);
        var v = tile.querySelector('video'), label = tile.lastChild;
        label.textContent = ch.name;
        v.muted = true;
        function error() { label.textContent = ch.name + ' · البث غير مدعوم أو الاتصال مرفوض'; }
        v.onerror = error;
        v.src = IPTV.urlFor(ch);
        var p = v.play();
        if (p && p.catch) p.catch(error);
        return v;
      });
      var sound = 0;
      videos[0].muted = false;
      App.modal({ wide:true, title:'مشاهدة متعددة · مشغّل الجهاز', body:[grid], actions:[
        { label:'تبديل الصوت', fn:function () {
          videos[sound].muted = true;
          sound = (sound + 1) % count;
          videos[sound].muted = false;
        } },
        { label:'إغلاق', fn:App.closeModal }
      ], cleanup:function () {
        videos.forEach(function (v) { v.pause(); v.removeAttribute('src'); v.load(); });
      } });
    });
  }
  return { settings:settings, match:match, remind:remind, notify:notify, xml:xml, time:time, timestamp:timestamp };
})();
