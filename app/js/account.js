/* Account: the user's IPTV login (Xtream or M3U), phone setup with a QR code, and saved subscriptions. */
Screens.account = {
  title: 'الحساب والاشتراك', icon: 'user',

  mount: function (root) {
    var self = this;
    self.root = root;
    self.draft = Store.get('sub') || { type: 'xtream', name: '', server: '', username: '', password: '', url: '' };
    self.build();
    self.poll();
  },

  unmount: function () { clearInterval(this.pollTimer); },

  build: function (focusSel) {
    var self = this, d = self.draft;
    var root = self.root;
    root.innerHTML = '';
    var wrap = h('<div class="account"><div class="acc-card"></div><div class="acc-side"></div></div>');
    root.appendChild(wrap);
    var card = U.$('.acc-card', wrap), side = U.$('.acc-side', wrap);

    card.appendChild(h('<div class="acc-head"><div class="acc-ic">' + ICONS.icon('user') + '</div><div><div class="acc-title">اشتراك IPTV بتاعك</div>' +
      '<div class="acc-sub">اكتب البيانات اللي جاتلك من مزوّد الخدمة. بتتحفظ على التليفزيون بس.</div></div></div>'));

    var seg = h('<div class="seg"></div>');
    [{ id: 'xtream', name: 'Xtream Codes' }, { id: 'm3u', name: 'رابط M3U' }].forEach(function (t) {
      var b = h('<div class="seg-b' + (d.type === t.id ? ' on' : '') + '">' + U.esc(t.name) + '</div>');
      Nav.make(b, function () { self.collect(); d.type = t.id; self.build('.seg-b.on'); });
      seg.appendChild(b);
    });
    card.appendChild(seg);

    var fields = {};
    function add(key, label, icon, type, ph) {
      var f = App.field(label, d[key] || '', type, ph);
      f.el.classList.add('ifield');
      f.el.insertBefore(h('<span class="if-ic">' + ICONS.icon(icon) + '</span>'), f.el.firstChild);
      fields[key] = f;
      card.appendChild(f.el);
      return f;
    }
    if (d.type === 'm3u') {
      add('url', 'رابط M3U', 'link', 'url', 'https://example.com/get.php?username=...&type=m3u_plus');
    } else {
      add('server', 'رابط السيرفر', 'link', 'url', 'https://example.com');
      var row = h('<div class="if-row"></div>');
      card.appendChild(row);
      row.appendChild(add('username', 'اسم المستخدم', 'user', 'text').el);
      var pw = add('password', 'الباسورد', 'lock', self.showPw ? 'text' : 'password');
      row.appendChild(pw.el);
      var eye = h('<div class="if-eye">' + (self.showPw ? 'إخفاء' : 'إظهار') + '</div>');
      Nav.make(eye, function () { self.collect(); self.showPw = !self.showPw; self.build('.if-eye'); });
      row.appendChild(eye);
    }
    add('name', 'اسم للاشتراك (اختياري)', 'tag', 'text', 'مثلاً: اشتراك البيت');
    self.fields = fields;

    var acts = h('<div class="acc-acts"></div>');
    var go = h('<div class="hbtn primary acc-go">' + ICONS.icon('check') + '<span>اتصال وحفظ</span></div>');
    Nav.make(go, function () { self.save(); });
    acts.appendChild(go);
    if (Store.get('sub')) {
      var del = h('<div class="hbtn acc-del">مسح من التليفزيون</div>');
      Nav.make(del, function () {
        App.confirm('تمسح الاشتراك ده من التليفزيون؟', function () {
          var cur = Store.get('sub');
          Store.set('sub', null);
          Store.set('profiles', (Store.get('profiles') || []).filter(function (p) { return !sameSub(p, cur); }));
          IPTV.reset();
          self.draft = { type: 'xtream' };
          self.build();
          U.toast('اتمسح الاشتراك');
        });
      });
      acts.appendChild(del);
    }
    card.appendChild(acts);
    self.status = h('<div class="acc-status"></div>');
    card.appendChild(self.status);
    self.showStatus();

    /* Phone setup with QR */
    if (window.__SOBHY_STORE) {
      side.appendChild(h('<div class="panel"><h2>اتصال مباشر</h2><p>أدخل بيانات المصدر المصرح لك باستخدامه من لوحة مفاتيح التلفزيون. استخدم رابط HTTPS من مزوّدك. بعض الخوادم لا تسمح بالاتصال المباشر.</p></div>'));
    } else {
      var qr = h('<div class="panel acc-qr"><div class="aq-title">' + ICONS.icon('phone') + ' أسهل من موبايلك</div>' +
        '<div class="aq-body"><div class="aq-code"></div><ol class="aq-steps"><li>وصّل الموبايل على نفس الواي فاي</li><li>صوّر الكود بالكاميرا</li><li>اكتب بياناتك واضغط «ابعت»</li></ol></div>' +
        '<div class="aq-foot"><span class="aq-url">…</span><span class="aq-pin"></span></div></div>');
      side.appendChild(qr);
      Nav.make(qr, function () { self.refreshQr(); });
      qr.classList.add('no-scale');
      self.qr = qr;
      self.refreshQr();
    }

    /* Saved subscriptions */
    var profiles = Store.get('profiles') || [];
    if (profiles.length) {
      var pr = h('<div class="panel acc-profiles"><div class="aq-title">' + ICONS.icon('swap') + ' اشتراكاتك المحفوظة</div></div>');
      var cur = Store.get('sub');
      profiles.forEach(function (p) {
        var on = sameSub(p, cur);
        var r = h('<div class="row prof' + (on ? ' on' : '') + '"><span>' + U.esc(p.name || (p.type === 'm3u' ? 'رابط M3U' : p.username)) + '</span><span class="val">' + (on ? 'المستخدم دلوقتي' : U.esc(p.type === 'm3u' ? 'M3U' : 'Xtream')) + '</span></div>');
        Nav.make(r, function () {
          if (on) return;
          Store.set('sub', p); IPTV.reset();
          self.draft = JSON.parse(JSON.stringify(p));
          self.build();
          U.toast('اتغيّر الاشتراك لـ ' + (p.name || p.username || 'M3U'));
        });
        pr.appendChild(r);
      });
      side.appendChild(pr);
    }

    setTimeout(function () {
      if (!root.contains(wrap) || !U.$('#modal').classList.contains('hidden')) return;
      var f = focusSel && U.$(focusSel, root);
      Nav.focus(f || U.$('.ifield', root));
    }, 0);
  },

  collect: function () {
    var d = this.draft, f = this.fields || {};
    Object.keys(f).forEach(function (k) { d[k] = f[k].input.value.trim(); });
  },

  showStatus: function (html, tone) {
    var sub = Store.get('sub');
    if (html) { this.status.innerHTML = html; this.status.className = 'acc-status ' + (tone || ''); return; }
    if (!sub) { this.status.innerHTML = 'لسه مفيش اشتراك محفوظ.'; this.status.className = 'acc-status'; return; }
    var self = this;
    if (sub.type === 'm3u') { self.status.innerHTML = ICONS.icon('check') + ' محفوظ: رابط M3U'; self.status.className = 'acc-status ok'; return; }
    self.status.innerHTML = 'بتحقق من الاشتراك…';
    IPTV.login().then(function (info) {
      var exp = info.exp_date ? U.dateLong(new Date(Number(info.exp_date) * 1000)) : 'غير محدد';
      self.showStatus(ICONS.icon('check') + ' متصل · ينتهي ' + U.esc(exp) + ' · أجهزة ' + U.esc(info.active_cons || 0) + '/' + U.esc(info.max_connections || '?'), 'ok');
    }, function (e) { self.showStatus('مش قادر أوصل للسيرفر: ' + U.esc(e.message), 'bad'); });
  },

  save: function () {
    var self = this;
    self.collect();
    var d = self.draft;
    var sub = { type: d.type, name: d.name || '' };
    if (d.type === 'm3u') {
      if (!/^https?:\/\//i.test(d.url || '')) return U.toast('اكتب رابط M3U يبدأ بـ http');
      sub.url = d.url;
    } else {
      if (!d.server || !d.username || !d.password) return U.toast('اكتب السيرفر واسم المستخدم والباسورد');
      sub.server = d.server; sub.username = d.username; sub.password = d.password;
    }
    if (window.__SOBHY_STORE && sub.server && !/^https?:\/\//i.test(sub.server)) sub.server = 'https://' + sub.server;
    Store.set('sub', sub);
    IPTV.reset();
    U.loading(true, 'بتصل بالسيرفر…');
    IPTV.login().then(function (info) {
      var profiles = (Store.get('profiles') || []).filter(function (p) { return !sameSub(p, sub); });
      profiles.unshift(sub);
      Store.set('profiles', profiles.slice(0, 6));
      if (info.m3uCount != null) App.alert('تمام، الاشتراك شغال', 'لقيت ' + info.m3uCount + ' قناة في الرابط.');
      else {
        var exp = info.exp_date ? U.dateLong(new Date(Number(info.exp_date) * 1000)) : 'غير محدد';
        App.alert('تمام، الاشتراك شغال', 'الحالة: ' + U.esc(info.status || '') + '<br>ينتهي: ' + U.esc(exp) + '<br>عدد الأجهزة المسموح: ' + U.esc(info.max_connections || '?'));
      }
      self.build('.acc-go');
    }, function (e) {
      self.showStatus('الاتصال ما نجحش: ' + U.esc(e.message) + ' · البيانات اتحفظت، راجعها وجرّب تاني.', 'bad');
    }).then(function () { U.loading(false); });
  },

  refreshQr: function () {
    var self = this;
    Net.local('/setup-info').then(function (info) {
      var ip = (info.ips && info.ips[0]) || '';
      var url = 'http://' + ip + ':' + info.port + '/?pin=' + info.pin;
      U.$('.aq-url', self.qr).textContent = 'http://' + ip + ':' + info.port;
      U.$('.aq-pin', self.qr).textContent = 'الرمز ' + info.pin;
      Screens.account.drawQr(U.$('.aq-code', self.qr), url);
    }, function () {
      U.$('.aq-url', self.qr).textContent = 'الخدمة مش شغالة. اقفل التطبيق وافتحه تاني من TizenBrew.';
    });
  },

  drawQr: function (box, text) {
    var draw = function () {
      try {
        var q = window.qrcode(0, 'M');
        q.addData(text);
        q.make();
        box.innerHTML = q.createSvgTag({ cellSize: 7, margin: 2, scalable: true });
      } catch (e) { box.textContent = ''; }
    };
    if (window.qrcode) return draw();
    var s = document.createElement('script');
    s.src = 'vendor/qrcode.js';
    s.onload = draw;
    document.body.appendChild(s);
  },

  poll: function () {
    var self = this;
    clearInterval(self.pollTimer);
    if (!Net.proxy) return;
    self.pollTimer = setInterval(function () {
      Net.local('/setup-pending').then(function (p) {
        if (!p || !p.sub) return;
        self.draft = p.sub;
        self.build('.acc-go');
        U.toast('وصلت البيانات من الموبايل. بجرّبها دلوقتي…');
        self.save();
      }, function () { });
    }, 2500);
  }
};

function sameSub(a, b) {
  if (!a || !b || a.type !== b.type) return false;
  return a.type === 'm3u' ? a.url === b.url : (a.server === b.server && a.username === b.username);
}
