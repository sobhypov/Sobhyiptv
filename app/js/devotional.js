/* Quran audio catalogue and prayer reminders. */
var Devotional = (function () {
  var reciters = [], surahs = [], loading = null, audio = null, queue = [], index = -1;
  var sleep = null, sleepAt = 0, current = null, lastSave = 0, prayerData = null, shown = {};
  var api = 'https://www.mp3quran.net/api/v3/';
  function prefs() {
    var p = Store.get('devotionalPrefs') || {};
    return { reminders: p.reminders !== false, lead: [5, 10, 15, 30].indexOf(p.lead) >= 0 ? p.lead : 15,
      atPrayer: p.atPrayer !== false, sound: p.sound === true, storyUrl: p.storyUrl || '' };
  }
  function save(p) { Store.set('devotionalPrefs', p); }
  function catalogue() {
    if (reciters.length && surahs.length) return Promise.resolve({ reciters: reciters, surahs: surahs });
    if (loading) return loading;
    if(typeof GrintaQuranCatalog!=='undefined' && GrintaQuranCatalog.reciters.length && GrintaQuranCatalog.surahs.length){
      reciters=GrintaQuranCatalog.reciters;surahs=GrintaQuranCatalog.surahs;
      // Refresh in the background. The bundled catalogue remains available offline.
      Promise.all([Net.json(api+'reciters?language=ar',25000),Net.json(api+'suwar?language=ar',25000)])
        .then(function(r){if((r[0].reciters||[]).length && (r[1].suwar||[]).length){
          reciters=r[0].reciters;surahs=r[1].suwar;
        }}).catch(function(){});
      return Promise.resolve({reciters:reciters,surahs:surahs});
    }
    loading = Promise.all([Net.json(api + 'reciters?language=ar', 25000), Net.json(api + 'suwar?language=ar', 25000)])
      .then(function (r) {
        reciters = (r[0].reciters || []).filter(function (x) { return x.name && Array.isArray(x.moshaf); });
        surahs = (r[1].suwar || []).filter(function (x) { return Number(x.id) > 0; });
        if (!reciters.length || !surahs.length) throw Error('دليل القراء غير متاح');
        return { reciters: reciters, surahs: surahs };
      }).then(function (r) { loading = null; return r; }, function (e) { loading = null; throw e; });
    return loading;
  }
  function quranTracks(reciter, moshaf, list) {
    var server = String(moshaf.server || '');
    if (!/^https:\/\//i.test(server)) return [];
    return list.filter(function (s) {
      var available = typeof moshaf.surah_list === 'string' ? moshaf.surah_list.split(',').map(Number) : moshaf.surah_list;
      return !Array.isArray(available) || available.indexOf(Number(s.id)) >= 0 ||
        available.indexOf(String(s.id)) >= 0;
    }).map(function (s) {
      var n = ('00' + s.id).slice(-3);
      return { id: 'q:' + moshaf.id + ':' + s.id, title: 'سورة ' + s.name, artist: reciter.name,
        detail: moshaf.name, url: server.replace(/\/?$/, '/') + n + '.mp3' };
    });
  }
  function stories() {
    var url = prefs().storyUrl;
    if (!/^https:\/\//i.test(url)) return Promise.resolve(typeof GrintaStoryCatalog !== 'undefined' ? GrintaStoryCatalog : []);
    return Net.json(url, 20000).then(function (j) {
      return (Array.isArray(j) ? j : (j.stories || [])).filter(function (s) {
        return s && s.title && /^https:\/\//i.test(s.url || '');
      }).map(function (s, i) {
        return { id: 'story:' + (s.id || s.url), title: String(s.title), artist: String(s.artist || 'قصص الأنبياء'),
          detail: String(s.category || 'قصص الأنبياء'), url: s.url, image: /^https:\/\//i.test(s.image || '') ? s.image : '' };
      });
    });
  }
  function emit() { if (typeof document !== 'undefined') document.dispatchEvent(new Event('devotionalchange')); }
  function player() {
    if (!audio) {
      audio = document.createElement('audio'); audio.preload = 'none'; document.body.appendChild(audio);
      audio.addEventListener('timeupdate', function () {
        if (current && Date.now() - lastSave > 5000) { lastSave = Date.now(); remember(); }
      });
      audio.addEventListener('ended', function () { if (current) { var p = Store.get('devotionalProgress') || {}; delete p[current.id]; Store.set('devotionalProgress', p); } if (index + 1 < queue.length) start(queue, index + 1); else { current = null; emit(); } });
      ['play', 'pause', 'error'].forEach(function (ev) { audio.addEventListener(ev, emit); });
    }
    return audio;
  }
  function remember() {
    if (!current || !audio || audio.ended || !isFinite(audio.currentTime)) return;
    var p = Store.get('devotionalProgress') || {};
    p[current.id] = Math.floor(audio.currentTime); Store.set('devotionalProgress', p);
  }
  function start(list, i) {
    if (!list[i]) return;
    try { if (typeof Player !== 'undefined' && Player.isOpen()) Player.close(); } catch (e) {}
    try { if (typeof Radio !== 'undefined' && Radio.current()) Radio.stop(); } catch (e) {}
    var a = player(); remember(); queue = list.slice(); index = i; current = queue[i];
    var track = current, pos = (Store.get('devotionalProgress') || {})[track.id] || 0;
    a.onloadedmetadata = function () { if (current === track && pos > 0 && (!isFinite(a.duration) || pos < a.duration - 2)) { try { a.currentTime = pos; } catch (e) {} } };
    a.src = track.url;
    var recent = Store.get('devotionalRecent') || [];
    Store.set('devotionalRecent', [track].concat(recent.filter(function (t) { return t.id !== track.id; })).slice(0, 50));
    a.play().catch(function () { U.toast('تعذّر تشغيل الصوت، جرّب تسجيل تاني'); }); emit();
  }
  function stop() { remember(); if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); } current = null; index = -1; queue = []; emit(); }
  function toggle() { if (!current) return; if (player().paused) audio.play().catch(function () {U.toast('تعذّر استئناف الصوت، جرّب تاني');emit();}); else audio.pause(); }
  function next(delta) {
    if (queue[index + delta]) start(queue, index + delta);
    else if(current)U.toast(delta>0?'مفيش تسجيل بعده في القائمة':'ده أول تسجيل في القائمة');
  }
  function seek(delta) { if (audio && current) { try { audio.currentTime = Math.max(0, Math.min(isFinite(audio.duration) ? audio.duration : Infinity, audio.currentTime + delta)); } catch (e) {} } }
  function sleepTimer(minutes) {
    clearTimeout(sleep); sleepAt = minutes ? Date.now() + minutes * 60000 : 0;
    if (minutes) sleep = setTimeout(function () { stop(); sleepAt = 0; }, minutes * 60000);
    emit();
  }
  function popup(title, message) {
    var box = document.getElementById('prayer-notice');
    if (!box) { box = document.createElement('div'); box.id = 'prayer-notice'; box.setAttribute('role', 'status'); document.body.appendChild(box); }
    box.textContent = ''; var b = document.createElement('strong'); b.textContent = title; box.appendChild(b);
    var s = document.createElement('span'); s.textContent = message; box.appendChild(s);
    box.classList.add('visible'); clearTimeout(popup.timer);
    popup.timer = setTimeout(function () { box.classList.remove('visible'); }, 9000);
  }
  function checkPrayer(now) {
    var p = prefs(); if (!p.reminders || !prayerData || !prayerData.times) return;
    var day = U.ymd(now);
    // A stale cache must never generate alerts for a different date or city.
    var city = Store.get('city');
    if (prayerData.tag !== city.lat.toFixed(2) + ',' + city.lon.toFixed(2) + ':' + day) return;
    prayerData.times.forEach(function (t) {
      if (t.id === 'Sunrise' || !/^\d\d:\d\d$/.test(t.hm)) return;
      var hm = t.hm.split(':'), at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), +hm[0], +hm[1]);
      var diff = (+at - +now) / 60000, key = day + ':' + t.id;
      if (diff > 0 && diff <= p.lead && diff > p.lead - 1 && !shown[key + ':lead']) {
        shown[key + ':lead'] = true; popup('موعد الصلاة قريب', 'متبقي ' + Math.ceil(diff) + ' دقيقة على صلاة ' + t.name);
      }
      if (diff <= 0 && diff > -1 && p.atPrayer && !shown[key + ':at']) {
        shown[key + ':at'] = true; popup('حان وقت صلاة ' + t.name, 'تقبّل الله طاعتكم');
        // Optional local notification tone. No recorded adhan is bundled.
        if (p.sound) { try { var ctx = new (window.AudioContext || window.webkitAudioContext)(), osc = ctx.createOscillator(), gain = ctx.createGain(); osc.connect(gain); gain.connect(ctx.destination); gain.gain.value = 0.035; osc.frequency.value = 660; osc.start(); osc.stop(ctx.currentTime + 0.35); osc.onended = function () { ctx.close(); }; } catch (e) {} }
      }
    });
  }
  function refreshPrayer() { return Daily.prayer().then(function (p) { prayerData = p; checkPrayer(new Date()); }); }
  function begin() { refreshPrayer().catch(function () {}); setInterval(function () { checkPrayer(new Date()); }, 15000); setInterval(function () { refreshPrayer().catch(function () {}); }, 60000); }
  function fav() { return Store.get('devotionalFavs') || []; }
  function toggleFav(t) { var f = fav(), has = f.some(function (x) { return x.id === t.id; }); Store.set('devotionalFavs', has ? f.filter(function (x) { return x.id !== t.id; }) : [t].concat(f)); return !has; }
  function playlists() { return Store.get('devotionalLists') || []; }
  function addList(name, tracks) { var l = playlists(); l.push({ name: name, tracks: tracks }); Store.set('devotionalLists', l); }
  return { catalogue: catalogue, tracks: quranTracks, stories: stories, start: start, stop: stop, toggle: toggle, next: next,
    seek: seek, sleep: sleepTimer,
    status: function(){return {position:audio?audio.currentTime:0,duration:audio&&isFinite(audio.duration)?audio.duration:0};},
    seekTo: function(t){if(audio&&current&&isFinite(t)){try{audio.currentTime=Math.max(0,Math.min(isFinite(audio.duration)?audio.duration:Infinity,t));}catch(e){}}},
    current: function () { return current; }, playing: function () { return !!audio && !audio.paused; },
    prefs: prefs, save: save, popup: popup, begin: begin, beginRefresh: refreshPrayer, checkPrayer: checkPrayer, fav: fav, toggleFav: toggleFav, playlists: playlists, addList: addList };
})();

Screens.devotional = {
  title: 'القرآن وقصص الأنبياء', icon: 'mosque',
  mount: function (root) {
    var self = this;
    self.root = root; self.mode = 'reciters'; self.query = ''; self.group = 'all'; self.selected = null;
    self.draw();
  },
  draw: function () {
    var self = this, host = self.root;
    host.innerHTML = '';
    var root=h('<div class="devotional-page"></div>');
    host.appendChild(root);
    var top = h('<div class="dev-head"><div><small>المكتبة الصوتية</small><h2>القرآن وقصص الأنبياء</h2></div><div class="dev-actions"></div></div>');
    root.appendChild(top);
    if(typeof DevArt!=='undefined')DevArt.carousel(root,function(slide){
      self.mode=slide.stories?'stories':'reciters';self.query=slide.reader||'';self.group='all';self.draw();
    });
    var actions = U.$('.dev-actions', top);
    function button(label, fn) { var b = h('<div class="row">' + U.esc(label) + '</div>'); Nav.make(b, fn); actions.appendChild(b); }
    if (self.mode === 'surahs') button('رجوع للقراء', function () { self.mode = 'reciters'; self.query = ''; self.draw(); });
    if (self.mode === 'versions') button('رجوع للقراء', function () { self.mode = 'reciters'; self.query = ''; self.draw(); });
    button('القراء', function () { self.mode = 'reciters'; self.query = ''; self.draw(); });
    button('المشغّل', function () {
      if (!Devotional.current()) return U.toast('اختار تسجيل الأول');
      DevArt.controls();
    });
    button('القصص', function () { self.mode = 'stories'; self.query = ''; self.draw(); });
    button('المفضلة', function () { self.mode = 'fav'; self.query = ''; self.draw(); });
    button('قوائم التشغيل', function () { self.mode = 'lists'; self.query = ''; self.draw(); });
    button('آخر تشغيل', function () { self.mode = 'recent'; self.query = ''; self.draw(); });
    var crumb=h('<div class="dev-crumb">'+U.esc(self.mode==='surahs'?'القراء · '+self.selected.reciter.name+' · '+self.selected.moshaf.name:
      self.mode==='versions'?'القراء · '+self.selected.reciter.name:'اختار عنصر من المحتوى واضغط موافق')+'</div>');
    root.appendChild(crumb);
    var search = App.field('بحث في المكتبة', self.query, 'text', 'اسم القارئ أو السورة');
    search.input.style.direction = 'rtl'; root.appendChild(search.el);
    search.input.addEventListener('input', function () { self.query = search.input.value; self.filter(); });
    search.input._onDone = function () { Nav.focus(search.el); };
    var groups = h('<div class="dev-actions dev-groups"></div>'); root.appendChild(groups);
    if (self.mode === 'reciters') {
      [['all','كل القراء'],['murattal','مرتل'],['mujawwad','مجود']].forEach(function (g) {
        var b = h('<div class="row' + (self.group === g[0] ? ' btn' : '') + '">' + g[1] + '</div>');
        Nav.make(b, function () { self.group = g[0]; self.draw(); }); groups.appendChild(b);
      });
    }
    var cols = h('<div class="cols dev-cols"><div class="col" style="flex:1"><div class="col-title"><span>'+
      (self.mode==='surahs'?'السور':self.mode==='versions'?'الروايات':self.mode==='reciters'?'القراء':'المحتوى')+
      '</span><small>↑ ↓ للتنقل · موافق للاختيار</small></div><div class="dev-list" style="display:flex;flex:1"></div></div><div class="col info panel"></div></div>');
    root.appendChild(cols);
    var listEl = h('<div style="flex:1"></div>'); U.$('.dev-list', cols).appendChild(listEl);
    self.info = U.$('.info', cols);
    self.list = new VList(listEl, { rowH: 80, clickable:true, empty: 'جاري التحميل…',
      render: function (x) { return '<span class="dev-avatar"><img alt="" src="'+DevArt.image(x.reciter?x.name:'',String(x.title||'').length)+'"></span><span class="nm">' + U.esc(x.title || x.name) + '<small>' + U.esc(x.artist || '') + '</small></span>'; },
      onFocusItem: function (x) { if(root.isConnected)self.preview(x); }, onSelect: function (x) { if(root.isConnected)self.select(x); } });
    Nav.focus(listEl);
    root.addEventListener('click',function(e){
      var b=e.target.closest('.focusable');
      if(b && b._onSelect){Nav.focus(b);b._onSelect();}
    });
    var token = self.token = (self.token || 0) + 1;
    self.items = []; self.filter();
    var request = self.mode === 'reciters' ? Devotional.catalogue().then(function (c) {
      self.catalog = c; return c.reciters.map(function (r) { return { name: r.name, reciter: r }; });
    }) : self.mode === 'stories' ? Devotional.stories() :
      self.mode==='versions' ? Promise.resolve((self.selected.reciter.moshaf||[]).map(function(m){return {name:m.name,moshaf:m};})) :
      Promise.resolve(self.mode === 'lists' ? Devotional.playlists() : self.mode === 'fav' ? Devotional.fav() : self.mode === 'recent' ? (Store.get('devotionalRecent') || []) :
        self.selected && self.catalog ? Devotional.tracks(self.selected.reciter, self.selected.moshaf, self.catalog.surahs) : []);
    request.then(function (items) {
      if (self.token !== token || !root.isConnected || App.current()!=='devotional') return;
      self.items = items; self.list.opts.empty = self.mode === 'stories' && !items.length ? 'ضيف رابط مكتبة قصص صوتية مرخّصة من الإعدادات.' : 'مفيش نتائج.';
      self.filter();
    }, function () { if (self.token === token) { self.list.opts.empty = 'تعذّر تحميل المكتبة. راجع اتصال الإنترنت وافتح القسم تاني.'; self.list.setItems([]); } });
  },
  filter: function () {
    var self = this, norm = function (s) { return String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/[\u064b-\u065f]/g, ''); };
    var q = norm(self.query);
    var items = (self.items || []).filter(function (x) {
      if (q && norm([x.name, x.title, x.artist].join(' ')).indexOf(q) < 0) return false;
      if (self.mode !== 'reciters' || self.group === 'all') return true;
      return (x.reciter.moshaf || []).some(function (m) { return self.group === 'mujawwad' ? /مجود|مجوّد/.test(m.name) : /مرتل|مرتّل/.test(m.name); });
    });
    self.visible = items; self.list.setItems(items, 0);
  },
  preview: function (x) {
    if (!x) return;
    var self = this, info = self.info;
    info.innerHTML = '<div class="dev-preview"><div class="dev-portrait"><img alt="" src="'+DevArt.image(x.reciter?x.name:'',String(x.title||'').length)+'"></div><h2>' + U.esc(x.title || x.name) + '</h2><p class="muted">' + U.esc(x.artist || 'اختر رواية التلاوة والسورة للاستماع') + '</p><div class="dev-actions"></div></div>';
    var acts = U.$('.dev-actions', info);
    function button(label, fn) { var b = h('<div class="row">' + U.esc(label) + '</div>'); Nav.make(b, fn); acts.appendChild(b); }
    if (x.moshaf) {
      button('عرض السور',function(){self.select(x);});
    } else if (x.reciter) {
      button('اختيار الرواية', function () { self.select(x); });
    } else if (x.url) {
      button('تشغيل', function () { Devotional.start(self.visible, self.visible.indexOf(x)); });
      button('مفضلة', function () { U.toast(Devotional.toggleFav(x) ? 'اتضافت للمفضلة' : 'اتشالت من المفضلة'); });
      button('حفظ قائمة التشغيل', function () {
        var f = App.field('اسم القائمة', '', 'text');
        App.modal({ title: 'قائمة تشغيل جديدة', body: [f.el], focus: f.el, actions: [
          { label: 'حفظ', fn: function () { if (!f.input.value.trim()) return; Devotional.addList(f.input.value.trim(), self.visible); App.closeModal(); } },
          { label: 'إلغاء', fn: App.closeModal }] });
      });
    } else if (x.tracks) {
      button('تشغيل القائمة', function () { Devotional.start(x.tracks, 0); });
      button('حذف القائمة', function () { Store.set('devotionalLists', Devotional.playlists().filter(function (l) { return l.name !== x.name; })); self.draw(); });
    }
  },
  select: function (x) {
    var self = this;
    if (x.reciter) {
      var ms = x.reciter.moshaf || [];
      if(!ms.length)return U.toast('مفيش روايات متاحة للقارئ ده');
      self.selected={reciter:x.reciter};
      if(ms.length===1){self.selected.moshaf=ms[0];self.mode='surahs';}
      else self.mode='versions';
      self.query='';self.draw();
    } else if(x.moshaf){
      self.selected.moshaf=x.moshaf;self.mode='surahs';self.query='';self.draw();
    } else if (x.url) {
      Devotional.start(self.visible,self.visible.indexOf(x));
      U.toast('بدأ تشغيل '+x.title);
    }
  },
  back: function(){
    if(this.mode==='surahs'||this.mode==='versions'){
      this.mode=this.mode==='surahs'&&this.selected&&this.selected.reciter.moshaf.length>1?'versions':'reciters';
      this.query='';this.draw();return true;
    }
    if(this.mode!=='reciters'){this.mode='reciters';this.query='';this.draw();return true;}
    return false;
  },
  key: function (e) {
    if (e.keyCode === KEY.YELLOW && this.visible && this.list.current && this.list.current().url) {
      U.toast(Devotional.toggleFav(this.list.current()) ? 'اتضافت للمفضلة' : 'اتشالت من المفضلة'); return true;
    }
    return false;
  }
};
