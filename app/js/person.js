/* An actor's own films and series that are on the user's subscription. The list of their work
   comes from TMDB (needs the free TMDB key); each title is then looked up on the user's server. */
Screens.person = {
  title: 'الممثل', icon: 'search',
  mount: function (root, params) {
    var self = this;
    var p = params || {};
    var key = (Store.get('tmdbKey') || '').trim();
    if (!key || !p.id) { App.go('search', { q: p.name || '', hint: 'علشان أجيب أفلام الممثل نفسه بس، ضيف مفتاح TMDB المجاني من صفحة الموبايل (الإعدادات ← ريموت الموبايل ← المفاتيح). دلوقتي ده بحث بالاسم.' }); return; }
    var base = 'https://api.themoviedb.org/3/person/' + encodeURIComponent(p.id) + '/';
    var work = {};
    function credits(kind) {
      if (work[kind]) return work[kind];
      work[kind] = Net.json(base + kind + '_credits?api_key=' + encodeURIComponent(key) + '&language=ar', 15000).then(function (j) {
        var list = ((j && j.cast) || []).filter(function (c) { return (c.vote_count || 0) > 3 || c.popularity > 2; });
        list.sort(function (a, b) { return (b.vote_count || 0) - (a.vote_count || 0); });
        return list.slice(0, 60).map(function (c) {
          return { title: c.title || c.name || '', original: c.original_title || c.original_name || '' };
        });
      }).then(function (recs) {
        return Details.inLibrary({ type: kind === 'tv' ? 'series' : 'movie', id: -1 }, recs);
      });
      return work[kind];
    }
    self.ui = mediaBrowser(root, {
      type: 'movie', catTitle: p.name || 'الممثل', hint: 'من شغله اللي موجود في اشتراكك · OK للتفاصيل', render: Cards.media,
      load: function (cat) {
        return credits(cat.id).then(function (list) {
          if (!list.length) throw new Error(Net.proxy ? 'مش لاقي ' + (cat.id === 'tv' ? 'مسلسلات' : 'أفلام') + ' ليه في اشتراكك.' : 'خدمة التطبيق لازم تكون شغالة علشان أدوّر في اشتراكك.');
          return list;
        });
      },
      onSelect: function (it) { Trailer.stopStage(); Details.open(it, self.ui.grid.el); }
    });
    self.ui.cats.setItems([{ id: 'movie', name: 'أفلامه' }, { id: 'tv', name: 'مسلسلاته' }], 0);
  },
  unmount: function () { if (this.ui && this.ui.destroy) this.ui.destroy(); this.ui = null; },
  back: function () {
    if (this.ui && this.ui.grid && Nav.current() === this.ui.grid.el) { Nav.focus(this.ui.cats.el); return true; }
    App.go('home');
    return true;
  }
};
