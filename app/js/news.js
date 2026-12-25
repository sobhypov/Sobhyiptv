/* News headlines from RSS/Atom feeds the user can edit in Settings. */
var News = (function () {
  var cache = {}; // url -> { at, items }

  function text(node, sel) {
    if (!node) return '';
    var n = node.getElementsByTagName(sel)[0];
    return n ? (n.textContent || '').trim() : '';
  }

  function findImage(item, html) {
    var media = item.getElementsByTagName('media:content')[0] || item.getElementsByTagName('media:thumbnail')[0] || item.getElementsByTagName('enclosure')[0];
    if (media && media.getAttribute('url')) return media.getAttribute('url');
    var m = /<img[^>]+src=["']([^"']+)["']/i.exec(html || '');
    return m ? m[1] : '';
  }

  function parse(xml, feedName) {
    var doc = new DOMParser().parseFromString(xml, 'text/xml');
    if (doc.getElementsByTagName('parsererror').length && !doc.getElementsByTagName('item').length) {
      // Some feeds are not strict XML; try the HTML parser.
      doc = new DOMParser().parseFromString(xml, 'text/html');
    }
    var items = Array.prototype.slice.call(doc.getElementsByTagName('item'));
    var atom = false;
    if (!items.length) { items = Array.prototype.slice.call(doc.getElementsByTagName('entry')); atom = true; }
    return items.slice(0, 40).map(function (it) {
      var raw = atom ? (text(it, 'summary') || text(it, 'content')) : (text(it, 'description') || text(it, 'content:encoded'));
      var dateStr = text(it, 'pubDate') || text(it, 'dc:date') || text(it, 'updated') || text(it, 'published');
      var d = dateStr ? new Date(dateStr) : null;
      return {
        title: U.stripHtml(text(it, 'title')),
        desc: U.stripHtml(raw),
        img: findImage(it, raw),
        date: d && !isNaN(d.getTime()) ? d : null,
        source: feedName
      };
    }).filter(function (x) { return x.title; });
  }

  function load(feed, force) {
    var c = cache[feed.url];
    if (c && !force && Date.now() - c.at < 5 * 60 * 1000) return Promise.resolve(c.items);
    return Net.text(feed.url, 20000).then(function (xml) {
      var items = parse(xml, feed.name);
      if (!items.length) throw new Error('مفيش أخبار في المصدر ده');
      cache[feed.url] = { at: Date.now(), items: items };
      return items;
    });
  }

  function loadAll() {
    var feeds = Store.get('feeds');
    var failed = 0;
    return Promise.all(feeds.map(function (f) { return load(f).catch(function () { failed++; return []; }); })).then(function (lists) {
      if (feeds.length && failed === feeds.length) throw new Error('تعذّر تحميل الأخبار');
      var all = [];
      lists.forEach(function (l) { all = all.concat(l.slice(0, 8)); });
      all.sort(function (a, b) { return (b.date || 0) - (a.date || 0); });
      return all;
    });
  }

  function ago(d) {
    if (!d) return '';
    var min = Math.round((Date.now() - d.getTime()) / 60000);
    if (min < 1) return 'دلوقتي';
    if (min < 60) return 'من ' + min + ' دقيقة';
    var h = Math.round(min / 60);
    if (h < 24) return 'من ' + h + ' ساعة';
    return U.dateShort(d);
  }

  return { load: load, loadAll: loadAll, ago: ago, parse: parse };
})();
