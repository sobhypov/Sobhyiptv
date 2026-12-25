/* Settings: account link, parental lock, themes, ratings, news feeds, leagues, free lists, player. */
Screens.settings = {
  title: 'الإعدادات', icon: 'gear',
  /* Six groups, each a tab on the side, so anything is two presses away. */
  GROUPS: [
    { id: 'account', name: 'الحساب والاشتراك', icon: 'user', re: /^(الحساب|القنوات المجانية|ريموت الموبايل)/ },
    { id: 'look', name: 'الشكل', icon: 'tv', re: /^(الثيم|الشريط اللي تحت|شريط «تابعنا»)/ },
    { id: 'ball', name: 'الكورة', icon: 'ball', re: /^(الدوريات|تنبيهات الماتشات)/ },
    { id: 'family', name: 'العيلة', icon: 'people', re: /^(ملفات المشاهدة|وضع الأطفال|قفل الكبار)/ },
    { id: 'content', name: 'المحتوى', icon: 'news', re: /^(دليل البرامج|مصادر الأخبار|الصلاة والطقس|إشعارات الصلاة|تصنيفات الأخبار|التقييمات أونلاين)/ },
    { id: 'play', name: 'التشغيل والمساعدة', icon: 'play', re: /^(المشغّل|عام)/ }
  ],

  mount: function (root, params) {
    var self = this;
    root.innerHTML = '';
    var wrap = h('<div class="set-wrap"><div class="set-tabs"></div><div class="settings"><div class="settings-inner"></div></div></div>');
    root.appendChild(wrap);
    var outer = U.$('.settings', wrap);
    var inner = U.$('.settings-inner', outer);
    Nav.scroller(outer, inner);
    self.outer = outer;
    self.inner = inner;
    self.group = (params && params.group) || self.group || 'account';
    var tabs = U.$('.set-tabs', wrap);
    self.tabs = {};
    self.GROUPS.forEach(function (g) {
      var t = h('<div class="set-tab" data-g="' + g.id + '">' + ICONS.icon(g.icon) + '<span>' + U.esc(g.name) + '</span></div>');
      // Moving onto a tab shows its group at once, like the side menu.
      Nav.make(t, function () { var f = self.firstRow(); if (f) Nav.focus(f); }, function () { self.show(g.id); });
      tabs.appendChild(t);
      self.tabs[g.id] = t;
    });
    self.build();
    setTimeout(function () { Nav.focus(self.tabs[self.group]); }, 0);
  },

  // From a tab, the arrow toward the page goes to the group's first row (Arabic: the page is on the left).
  key: function (e) {
    var c = Nav.current();
    if (e.keyCode === KEY.LEFT && c && c.classList.contains('set-tab')) { var f = this.firstRow(); if (f) { Nav.focus(f); return true; } }
    return false;
  },

  back: function () {
    var c = Nav.current();
    if (c && this.inner && this.inner.contains(c)) { Nav.focus(this.tabs[this.group]); return true; }
    return false;
  },

  groupOf: function (title) {
    for (var i = 0; i < this.GROUPS.length; i++) if (this.GROUPS[i].re.test(title)) return this.GROUPS[i].id;
    return 'play';
  },

  show: function (id) {
    var self = this;
    self.group = id;
    Object.keys(self.tabs).forEach(function (k) { self.tabs[k].classList.toggle('on', k === id); });
    U.$$('[data-g]', self.inner).forEach(function (el) { el.classList.toggle('hidden', el.getAttribute('data-g') !== id); });
    var first = U.$('[data-g="' + id + '"]', self.inner);
    if (first && self.outer._scrollTo) self.outer._scrollTo(first.querySelector('h3') || first);
  },

  firstRow: function () { return U.$$('[data-g="' + this.group + '"] .focusable', this.inner)[0]; },

  section: function (title) {
    var s = h('<div class="sec"><h3>' + U.esc(title) + '</h3></div>');
    s.setAttribute('data-g', this.groupOf(title));
    this.inner.appendChild(s);
    return s;
  },

  row: function (parent, label, val, fn, cls) {
    var r = h('<div class="row ' + (cls || '') + '"><span>' + U.esc(label) + '</span>' + (val != null ? '<span class="val">' + U.esc(val) + '</span>' : '') + '</div>');
    Nav.make(r, fn);
    parent.appendChild(r);
    return r;
  },

  build: function () {
    var self = this;
    self.inner.innerHTML = '';
    var version = TVUpdate.version();
    var keepFocus = Nav.current() && self.inner.contains(Nav.current()) ? Nav.current().textContent : null;
    var connection = window.__SOBHY_STORE ? 'تطبيق سامسونج مستقل · اتصال مباشر' :
      'الخدمة: ' + (Net.proxy ? 'شغالة (' + (Net.status.version || '?') + ')' : 'مش شغالة لسه');
    self.inner.appendChild(h('<div class="hint" data-g="play" style="padding:0 10px 10px;font-size:20px">Grinta IPTV نسخة ' + U.esc(version) + ' · ' + U.esc(connection) + '</div>'));

    /* Account */
    var sub = Store.get('sub');
    var s1 = self.section('الحساب');
    var acc = h('<div class="row acc-row" data-autofocus><span class="ar-ic">' + ICONS.icon('user') + '</span><span class="ar-t"><b>الحساب والاشتراك</b><small>' +
      U.esc(sub ? (sub.name || (sub.type === 'm3u' ? 'رابط M3U' : 'اشتراك Xtream')) + ' · اضغط للتعديل أو لإضافة اشتراك تاني' : 'لسه مفيش اشتراك · اضغط عشان تضيفه') + '</small></span><span class="val">›</span></div>');
    Nav.make(acc, function () { App.go('account'); });
    s1.appendChild(acc);
    TVTools.settings(self);

    /* Parental lock */
    var par = Parental.settings();
    var sP = self.section('قفل الكبار');
    self.row(sP, 'إخفاء تصنيفات الكبار', par.on ? 'شغال' : 'مقفول', function () {
      var p = Parental.settings(); p.on = !p.on; Store.set('parental', p); Parental.lock(); IPTV.reset();
      this.querySelector('.val').textContent = p.on ? 'شغال' : 'مقفول';
    });
    self.row(sP, 'تغيير الرمز', '••••', function () {
      var oldF = App.field('الرمز الحالي', '', 'password'), newF = App.field('الرمز الجديد (4 أرقام)', '', 'password');
      App.modal({ title: 'تغيير رمز قفل الكبار', body: [oldF.el, newF.el], focus: oldF.el, actions: [
        { label: 'حفظ', primary: true, fn: function () {
          var p = Parental.settings();
          if (oldF.input.value.trim() !== p.pin) return U.toast('الرمز الحالي غلط');
          if (!/^\d{4,8}$/.test(newF.input.value.trim())) return U.toast('الرمز لازم يكون من 4 لـ 8 أرقام');
          p.pin = newF.input.value.trim(); Store.set('parental', p); App.closeModal(); U.toast('اتغيّر الرمز');
        } },
        { label: 'إلغاء', fn: App.closeModal }
      ] });
    });

    /* News feeds */
    var s3 = self.section('مصادر الأخبار (RSS)');
    Store.get('feeds').forEach(function (f, i) {
      self.row(s3, f.name, f.url, function () { self.editFeed(i); });
    });
    self.row(s3, '+ إضافة مصدر أخبار', null, function () { self.editFeed(-1); }, 'btn');

    /* Leagues */
    var s4 = self.section('الدوريات اللي تظهر في الماتشات');
    var g4 = h('<div class="grid-toggles"></div>');
    s4.appendChild(g4);
    var chosen = Store.get('leagues');
    LEAGUES.forEach(function (l) {
      var t = h('<div class="toggle' + (chosen.indexOf(l.id) >= 0 ? ' on' : '') + '"><span>' + U.esc(l.name) + '</span><span class="sw"><i></i></span></div>');
      Nav.make(t, function () {
        var cur = Store.get('leagues');
        var i = cur.indexOf(l.id);
        if (i >= 0) cur.splice(i, 1);
        else {
          // keep the catalog order
          cur.push(l.id);
          cur.sort(function (a, b) { return LEAGUES.map(function (x) { return x.id; }).indexOf(a) - LEAGUES.map(function (x) { return x.id; }).indexOf(b); });
        }
        Store.set('leagues', cur);
        t.classList.toggle('on', i < 0);
      });
      g4.appendChild(t);
    });

    /* Free lists */
    var s5 = self.section('القنوات المجانية (قوائم iptv-org العامة)');
    var g5 = h('<div class="grid-toggles"></div>');
    s5.appendChild(g5);
    var onLists = Store.get('freeLists');
    FREE_LISTS.forEach(function (l) {
      var t = h('<div class="toggle' + (onLists.indexOf(l.id) >= 0 ? ' on' : '') + '"><span>' + U.esc(l.name) + '</span><span class="sw"><i></i></span></div>');
      Nav.make(t, function () {
        var cur = Store.get('freeLists');
        var i = cur.indexOf(l.id);
        if (i >= 0) cur.splice(i, 1); else cur.push(l.id);
        Store.set('freeLists', cur);
        t.classList.toggle('on', i < 0);
      });
      g5.appendChild(t);
    });

    /* Look */
    var sL = self.section('الثيم');
    var tg = h('<div class="theme-grid"></div>');
    sL.appendChild(tg);
    THEMES.forEach(function (th) {
      var cur = Theme.current().id === th.id;
      var p = th.preview;
      var x = h('<div class="theme-card' + (cur ? ' cur' : '') + '">' +
        '<div class="tc-prev" style="background:' + p[0] + '"><i style="background:' + p[1] + '"></i><b style="background:' + p[2] + '"></b><b style="background:' + p[2] + '"></b><b style="background:' + p[2] + '"></b></div>' +
        '<div class="tc-name">' + U.esc(th.name) + (cur ? ' <span class="tc-on">مستخدم</span>' : '') + '</div><div class="tc-desc">' + U.esc(th.desc) + '</div></div>');
      Nav.make(x, function () {
        Store.set('theme', th.id);
        Theme.apply();
        App.rebuild('settings');
        U.toast('اتغيّر الثيم لـ ' + th.name);
      });
      tg.appendChild(x);
    });
    var motionNames = { full: 'كاملة', low: 'خفيفة (أسرع على التليفزيونات القديمة)' };
    self.row(sL, 'الحركة والتأثيرات', motionNames[Store.get('motion')] || motionNames.full, function () {
      var m = Store.get('motion') === 'low' ? 'full' : 'low';
      Store.set('motion', m); Theme.apply();
      this.querySelector('.val').textContent = motionNames[m];
    });

    /* Font */
    var fontNow = Store.get('font') || 'auto';
    self.row(sL, 'الخط', (FONTS.filter(function (f) { return f.id === fontNow; })[0] || FONTS[0]).name, function () {
      var i = FONTS.map(function (f) { return f.id; }).indexOf(Store.get('font') || 'auto');
      var f = FONTS[(i + 1) % FONTS.length];
      Store.set('font', f.id); Theme.apply();
      this.querySelector('.val').textContent = f.name;
    });
    var trNames = { true: 'شغال', false: 'مقفول' };
    self.row(sL, 'إعلان الفيلم في الخلفية', trNames[Store.get('trailers') !== false], function () {
      var v = Store.get('trailers') === false; Store.set('trailers', v);
      this.querySelector('.val').textContent = trNames[v];
    });

    /* Kids profile */
    var sK = self.section('وضع الأطفال');
    self.row(sK, 'افتح وضع الأطفال', 'كرتون وقنوات أطفال بس', function () { Kids.enter(); }, 'btn');
    sK.appendChild(h('<div class="hint" style="padding:0 10px 6px">في وضع الأطفال القائمة والإعدادات بتختفي، والخروج محتاج رمز قفل الكبار.</div>'));

    /* Bottom bar: news or ads */
    var ac = Ads.cfg();
    var sAd = self.section('الشريط اللي تحت');
    var modeNames = { auto: 'إعلانات مؤقتة ثم أخبار', news: 'الأخبار فقط', ads: 'الإعلانات المتاحة ثم أخبار' };
    self.row(sAd, 'الشريط بيعرض', modeNames[ac.mode], function () {
      var c = Ads.cfg(); c.mode = ({ auto: 'news', news: 'ads', ads: 'auto' })[c.mode] || 'auto'; Ads.saveCfg(c); Ads.shareWithPhone(); App.refreshTicker();
      this.querySelector('.val').textContent = modeNames[c.mode];
      if (c.mode === 'ads' && !Ads.local().length) U.toast('لسه مفيش إعلانات، ضيفها من «لوحة الإعلانات». لحد ما تضيف هيفضل يعرض الأخبار.');
    });
    self.row(sAd, 'لوحة الإعلانات', 'إضافة وتعديل ونشر (بالرمز)', function () { AdsAdmin.open(function () { self.build(); }); });
    var spNames = { slow: 'بطيء', normal: 'عادي', fast: 'سريع' }, spOrder = ['slow', 'normal', 'fast'];
    self.row(sAd, 'سرعة الإعلانات', spNames[ac.speed], function () {
      var c = Ads.cfg(); c.speed = spOrder[(spOrder.indexOf(c.speed) + 1) % 3]; Ads.saveCfg(c); App.refreshTicker();
      this.querySelector('.val').textContent = spNames[c.speed];
    });
    if (!window.__SOBHY_STORE) sAd.appendChild(h('<div class="hint" style="padding:0 10px 6px">تقدر تعمل كل ده من موبايلك كمان: الإعدادات ← ريموت الموبايل ← «إعلانات الشريط اللي تحت». الإعلانات بتوصل لكل اللي مشغّلين التطبيق لما تنشرها في ملف ads.json على GitHub.</div>'));

    /* Follow-us banner */
    var pc = Promo.cfg();
    var sPr = self.section('شريط «تابعنا» (SobhyPOV)');
    var onNames = { true: 'ظاهر', false: 'مخفي' };
    self.row(sPr, 'إظهار الشريط', onNames[pc.on], function () { var c = Promo.cfg(); c.on = !c.on; Promo.save(c); this.querySelector('.val').textContent = onNames[c.on]; });
    var txtF = App.field('الجملة', pc.text, 'text');
    txtF.input.style.direction = 'rtl';
    txtF.input._onDone = function () { var c = Promo.cfg(); c.text = txtF.input.value.trim() || c.text; Promo.save(c); Nav.focus(txtF.el); };
    var userF = App.field('اليوزر نيم', pc.user, 'text', 'SobhyPOV');
    userF.input._onDone = function () { var c = Promo.cfg(); c.user = userF.input.value.trim().replace(/^@/, ''); Promo.save(c); Nav.focus(userF.el); };
    sPr.appendChild(txtF.el); sPr.appendChild(userF.el);
    var everyList = [5, 10, 15, 30, 60], durList = [10, 15, 20, 30];
    self.row(sPr, 'بيظهر كل', pc.every + ' دقيقة', function () {
      var c = Promo.cfg(); c.every = everyList[(everyList.indexOf(Number(c.every)) + 1) % everyList.length]; Promo.save(c);
      this.querySelector('.val').textContent = c.every + ' دقيقة';
    });
    self.row(sPr, 'بيفضل ظاهر', pc.dur + ' ثانية', function () {
      var c = Promo.cfg(); c.dur = durList[(durList.indexOf(Number(c.dur)) + 1) % durList.length]; Promo.save(c);
      this.querySelector('.val').textContent = c.dur + ' ثانية';
    });
    var posName = function (id) { return (PROMO_POSITIONS.filter(function (p) { return p.id === id; })[0] || PROMO_POSITIONS[0]).name; };
    self.row(sPr, 'مكانه على الشاشة', posName(pc.pos), function () {
      var c = Promo.cfg(); var ids = PROMO_POSITIONS.map(function (p) { return p.id; });
      c.pos = ids[(ids.indexOf(c.pos) + 1) % ids.length]; Promo.save(c);
      this.querySelector('.val').textContent = posName(c.pos);
      Promo.show(true);
    });
    var ipNames = { true: 'أيوه', false: 'لأ' };
    self.row(sPr, 'يظهر وإنت بتتفرج', ipNames[pc.inPlayer], function () { var c = Promo.cfg(); c.inPlayer = !c.inPlayer; Promo.save(c); this.querySelector('.val').textContent = ipNames[c.inPlayer]; });
    self.row(sPr, 'اعرضه دلوقتي', null, function () { Promo.show(true); }, 'btn');

    /* Today strip */
    var sD = self.section('الصلاة والطقس');
    self.row(sD, 'المدينة', Store.get('city').name, function () {
      var row = this;
      var f = App.field('اسم المدينة (عربي أو إنجليزي)', '', 'text', 'Cairo');
      f.input.style.direction = 'rtl';
      App.modal({ title: 'مدينة مواقيت الصلاة والطقس', body: [f.el], focus: f.el, actions: [
        { label: 'دوّر', primary: true, fn: function () {
          var q = f.input.value.trim(); if (!q) return;
          Daily.findCity(q).then(function (c) {
            if (!c) return U.toast('مش لاقي المدينة دي، جرّب اسم تاني');
            Store.set('city', c); App.closeModal(); row.querySelector('.val').textContent = c.name; U.toast('اتغيّرت المدينة لـ ' + c.name);
          }, function () { U.toast('تعذّر البحث دلوقتي'); });
        } },
        { label: 'إلغاء', fn: App.closeModal }
      ] });
    });

    var sP = self.section('إشعارات الصلاة');
    var pn = Devotional.prefs();
    var states = { true: 'شغال', false: 'مقفول' };
    [['reminders','التنبيه قبل الصلاة'],['atPrayer','التنبيه عند الأذان'],['sound','صوت تنبيه عند الأذان']].forEach(function (entry) {
      self.row(sP, entry[1], states[pn[entry[0]]], function () {
        var p = Devotional.prefs(); p[entry[0]] = !p[entry[0]]; Devotional.save(p); this.querySelector('.val').textContent = states[p[entry[0]]];
      });
    });
    self.row(sP, 'التنبيه قبل الصلاة بـ', pn.lead + ' دقيقة', function () {
      var p = Devotional.prefs(), a = [5,10,15,30]; p.lead = a[(a.indexOf(p.lead)+1)%a.length]; Devotional.save(p);
      this.querySelector('.val').textContent = p.lead + ' دقيقة';
    });
    var storyF = App.field('رابط JSON لمكتبة قصص صوتية مرخصة (HTTPS)', pn.storyUrl, 'url', 'https://');
    storyF.input._onDone = function () { var p = Devotional.prefs(); p.storyUrl = storyF.input.value.trim(); Devotional.save(p); Nav.focus(storyF.el); };
    sP.appendChild(storyF.el);
    self.row(sP, 'جرّب إشعار الصلاة', null, function () { Devotional.popup('موعد الصلاة قريب', 'متبقي 15 دقيقة على الصلاة التالية'); });
    var sN = self.section('تصنيفات الأخبار');
    [['politics','السياسة'],['sports','الرياضة'],['arts','الفن'],['movies','أفلام جديدة'],['series','مسلسلات جديدة'],['other','أخبار عامة']].forEach(function (entry) {
      var n = Store.get('newsPrefs') || {};
      self.row(sN, entry[1], states[n[entry[0]] !== false], function () {
        var n = Store.get('newsPrefs') || {}; n[entry[0]] = n[entry[0]] === false; Store.set('newsPrefs', n);
        this.querySelector('.val').textContent = states[n[entry[0]]]; App.refreshTicker();
      });
    });

    /* Match alerts */
    var sA = self.section('تنبيهات الماتشات');
    var leads = [5, 10, 15, 30, 60];
    self.row(sA, 'نبهني قبل الماتش بـ', Store.get('alertLead') + ' دقيقة', function () {
      var v = leads[(leads.indexOf(Number(Store.get('alertLead'))) + 1) % leads.length]; Store.set('alertLead', v);
      this.querySelector('.val').textContent = v + ' دقيقة';
    });
    var gNames = { true: 'شغال', false: 'مقفول' };
    self.row(sA, 'شريط الأجوان وإنت بتتفرج', gNames[Store.get('goalAlerts') !== false], function () {
      var v = Store.get('goalAlerts') === false; Store.set('goalAlerts', v); this.querySelector('.val').textContent = gNames[v];
    });
    var teams = Follow.data().teams;
    if (!teams.length) sA.appendChild(h('<div class="hint" style="padding:0 10px 6px">لسه مش متابع أي فريق. من شاشة الماتشات أو الجداول اضغط OK على فريقك.</div>'));
    teams.forEach(function (t) {
      var r = self.row(sA, t.name, 'إلغاء المتابعة', function () { Follow.toggleTeam(t, t.league); self.build(); });
      r.insertBefore(h(U.logo(t.logo, t.name, 'mt-lg')), r.firstChild);
    });
    self.row(sA, 'انسى القنوات اللي اخترتها للدوريات', null, function () { Store.set('leagueChannel', {}); U.toast('اتمسحت، هسألك تاني لما يجي ماتش'); });
    self.row(sA, 'جرّب شكل التنبيه', null, function () {
      var now = new Date(Date.now() + 15 * 60000);
      Follow.showAlert({ id: 'demo', league: 'eng.1', leagueName: 'الدوري الإنجليزي', date: now, tv: '', home: { name: 'Arsenal', logo: 'https://a.espncdn.com/i/teamlogos/soccer/500/359.png' }, away: { name: 'Chelsea', logo: 'https://a.espncdn.com/i/teamlogos/soccer/500/363.png' } }, 15);
    });

    /* Phone remote */
    if (!window.__SOBHY_STORE) PhoneRemote.panel(self.section('ريموت الموبايل'));

    /* Ratings */
    var sR = self.section('التقييمات أونلاين');
    var tmdbF = App.field('مفتاح TMDB (مجاني من themoviedb.org)', Store.get('tmdbKey') || '', 'text', 'API Key (v3)');
    var omdbF = App.field('مفتاح OMDb لتقييم IMDb (مجاني من omdbapi.com)', Store.get('omdbKey') || '', 'text', 'API Key');
    tmdbF.input._onDone = function () { Store.set('tmdbKey', tmdbF.input.value.trim()); Ratings.clearCache(); Nav.focus(tmdbF.el); };
    omdbF.input._onDone = function () { Store.set('omdbKey', omdbF.input.value.trim()); Ratings.clearCache(); Nav.focus(omdbF.el); };
    sR.appendChild(tmdbF.el); sR.appendChild(omdbF.el);
    sR.appendChild(h('<div class="hint" style="padding:0 10px 6px">من غير مفاتيح بيظهر تقييم سيرفر الاشتراك. مع TMDB بتظهر صور عريضة وقصة بالعربي، ومع OMDb تقييم IMDb وRotten Tomatoes.</div>'));

    /* Player */
    var s6 = self.section('المشغّل');
    var p = Store.get('player');
    var engNames = { auto: 'تلقائي (AVPlay لو متاح)', avplay: 'AVPlay (مشغّل سامسونج)', html5: 'HTML5' };
    var fmtNames = { auto: 'تلقائي', ts: 'TS', m3u8: 'HLS (m3u8)' };
    self.row(s6, 'نوع المشغّل', engNames[p.engine], function () {
      var order = ['auto', 'avplay', 'html5'];
      p.engine = order[(order.indexOf(p.engine) + 1) % order.length];
      Store.set('player', p); this.querySelector('.val').textContent = engNames[p.engine];
    });
    self.row(s6, 'صيغة البث المباشر (Xtream)', fmtNames[p.liveFormat], function () {
      var order = ['auto', 'ts', 'm3u8'];
      p.liveFormat = order[(order.indexOf(p.liveFormat) + 1) % order.length];
      Store.set('player', p); this.querySelector('.val').textContent = fmtNames[p.liveFormat];
    });
    var routeNames = { native: 'مشغّل التليفزيون العادي', mse: 'المشغّل الإضافي (MSE)', webaudio: 'Web Audio مع تعلية' };
    self.row(s6, 'طريقة الصوت (اختبار الصوت بيختارها)', routeNames[AudioRoute.path()], function () {
      var order = ['native', 'mse', 'webaudio'];
      var nx = order[(order.indexOf(AudioRoute.path()) + 1) % order.length];
      AudioRoute.setPath(nx);
      this.querySelector('.val').textContent = routeNames[nx];
      if (nx === 'webaudio' && !Net.proxy) U.toast('Web Audio محتاج خدمة التطبيق تكون شغالة');
    });
    s6.appendChild(h('<div class="hint" style="padding:4px 10px 10px">لو الصوت واطي على سماعة أو ساوند بار متوصلة بـ HDMI: إعدادات التليفزيون ← الصوت ← إعدادات الخبراء ← صيغة صوت الخرج الرقمي ← PCM.</div>'));
    var boostNames = { 1: 'من غير تعلية', 1.4: 'خفيفة', 1.8: 'متوسطة', 2.5: 'عالية', 3.5: 'عالية جدًا' };
    self.row(s6, 'تعلية الصوت (مع Web Audio)', boostNames[AudioRoute.boost()] || AudioRoute.boost(), function () {
      var order = [1, 1.4, 1.8, 2.5, 3.5];
      var i = order.indexOf(AudioRoute.boost());
      var nx = order[(i + 1) % order.length];
      AudioRoute.setBoost(nx);
      this.querySelector('.val').textContent = boostNames[nx];
    });
    var av = Player.hasAVPlay() ? 'متاح' : 'مش متاح هنا، هيستخدم HTML5';
    self.row(s6, 'مشغّل سامسونج AVPlay', av, function () { });
    if (!window.__SOBHY_STORE) self.row(s6, 'خدمة التطبيق (للأخبار والماتشات)', Net.proxy ? 'شغالة' : 'لسه بتبدأ…', function () {
      Net.init().then(function () { U.toast(Net.proxy ? 'الخدمة شغالة' : 'الخدمة لسه مش شغالة. لو فضلت كده، اقفل التطبيق وافتحه تاني من TizenBrew.'); });
    });
    self.row(s6, 'فحص التشغيل', 'بيجرّب كل حاجة ويقولك إيه اللي شغال', function () { App.go('diag'); }, 'btn');

    /* Reset */
    var s7 = self.section('عام');
    if (window.__SOBHY_STORE) {
      self.row(s7, 'نسخة سامسونج', version, function () { App.alert('التحديثات', 'تحديث هذه النسخة يتم من متجر تطبيقات سامسونج بعد نشرها.'); });
      self.row(s7, 'الخصوصية والبيانات', 'عرض', function () {
        App.alert('الخصوصية والبيانات', 'تُحفظ بيانات الاشتراك والمفضلة على هذا التلفزيون. يتصل التطبيق بمزوّد المحتوى ويستخدم Supabase للتفعيل ومزامنة حالة الاشتراك وإحصاءات مدة المشاهدة وطلبات الدعم. الخدمات الخارجية تتلقى عنوان الإنترنت عند الاتصال بها. اطلب حذف البيانات السحابية من الدعم. مسح الملفات المحلية لا يحذف سجل التفعيل.');
      });
    } else self.row(s7, 'فحص تحديث التطبيق', version, TVUpdate.check, 'btn');
    self.row(s7, 'رجّع كل الإعدادات للأصل', null, function () {
      App.confirm('ده هيمسح الاشتراك والمفضلة وكل الإعدادات من التليفزيون. متأكد؟', function () {
        Store.reset(); IPTV.reset(); self.draft = { type: 'xtream' }; self.build(); U.toast('رجعت الإعدادات للأصل');
      });
    }, 'danger');
    var about = h('<div class="hint" style="padding:0 10px">Grinta IPTV ' + U.esc(version) + ' · التطبيق مفيهوش أي اشتراك أو قنوات مدفوعة، وبيشغّل الاشتراك اللي إنت بتكتبه بس. القنوات المجانية من قوائم iptv-org العامة. الماتشات والجداول من ESPN و365Scores، ولوجوهات القنوات من قاعدة iptv-org، والصلاة من Aladhan، والطقس من Open-Meteo، والراديو من radio-browser.info.</div>');
    s7.appendChild(about);
    self.show(self.group);
    // A change rebuilds the page: stay on the same row.
    if (keepFocus) {
      var again = U.$$('[data-g="' + self.group + '"] .focusable', self.inner).filter(function (el) { return el.textContent === keepFocus; })[0];
      Nav.focus(again || self.firstRow() || self.tabs[self.group]);
    }
  },

  editFeed: function (i) {
    var self = this;
    var feeds = Store.get('feeds');
    var f = i >= 0 ? feeds[i] : { name: '', url: '' };
    var nameF = App.field('اسم المصدر', f.name, 'text');
    var urlF = App.field('رابط RSS', f.url, 'url', 'https://...');
    var actions = [
      { label: 'حفظ', primary: true, fn: function () {
        var n = nameF.input.value.trim(), u = urlF.input.value.trim();
        if (!n || !/^https?:\/\//i.test(u)) return U.toast('اكتب اسم ورابط يبدأ بـ http');
        if (i >= 0) feeds[i] = { name: n, url: u }; else feeds.push({ name: n, url: u });
        Store.set('feeds', feeds);
        App.closeModal(); self.build();
      } }
    ];
    if (i >= 0) actions.push({ label: 'حذف', fn: function () { feeds.splice(i, 1); Store.set('feeds', feeds); App.closeModal(); self.build(); } });
    actions.push({ label: 'إلغاء', fn: function () { App.closeModal(); } });
    App.modal({ title: i >= 0 ? 'تعديل مصدر' : 'مصدر أخبار جديد', body: [nameF.el, urlF.el], actions: actions, focus: nameF.el });
  }
};

/* The UI version comes from the loaded app bundle. The background service
 * and the TizenBrew module listing have independent version numbers. */
var TVUpdate = (function () {
  function version() {
    var script = document.querySelector('script[src*="js/app.js?v="]');
    var match = script && /[?&]v=(\d+\.\d+\.\d+)/.exec(script.src);
    return match ? match[1] : '?';
  }
  return { version:version };
})();
