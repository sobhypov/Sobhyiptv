"""Run with python3 tests/smoke.py. No real devices or accounts."""
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright
import sys

root = Path(sys.argv[1]).resolve() if len(sys.argv)>1 else Path(__file__).resolve().parents[1] / 'app'
base = 'http://localhost/'
calls = []
errors = []

def route(r):
    url = r.request.url
    if url.startswith(base):
        path = (root / url[len(base):].split('?')[0]).resolve()
        if path.is_file() and root in path.parents:
            return r.fulfill(path=path)
    if '/rest/v1/rpc/' in url:
        fn = url.split('/')[-1]
        calls.append(fn)
        if len(calls) == 1:
            return r.fulfill(status=503, json={}, headers={'Access-Control-Allow-Origin': '*'})
        data = {'device_register': {'id': 'test-device'},
                'device_sync': {'now': '2026-01-01T00:00:00Z',
                                'license': {'state': 'active' if 'device_activate' in calls else 'none'}},
                'device_activate': {'ok': True}}
        return r.fulfill(json=data[fn], headers={'Access-Control-Allow-Origin': '*'})
    r.abort()

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which('chromium'))
    page = browser.new_page(viewport={'width': 1920, 'height': 1080})
    page.set_default_timeout(6000)
    page.route('**/*', route)
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(base+'index.html')
    page.wait_for_function("document.querySelector('#cloud-lock')?.innerText.includes('HTTP 503')")
    page.evaluate("window.dispatchEvent(new KeyboardEvent('keydown',{keyCode:406}))")
    page.wait_for_function("document.querySelector('#cloud-lock')?.innerText.includes('TESTDE')")
    for digit in '123456789012':
        page.keyboard.press(digit)
    page.wait_for_function("Cloud.state()==='ok' && !document.querySelector('#cloud-lock')")
    assert calls.count('device_sync') == 2
    print('PASS activation failure, retry and sync with simulated server')
    page.evaluate("""() => {
        Store.set('favorites',[1,2,3,4].map(i=>({name:'test'+i,url:'/video'+i})));
        Store.set('progress',{demo:1});
        Store.set('viewer',1);
        if(Store.get('favorites').length || (Store.get('progress')||{}).demo) throw Error('profile leak');
        Store.set('viewer',0);
        if(Store.get('progress').demo!==1) throw Error('profile lost');
        Store.set('progress',{});
        Store.set('deduplicate',true);
        var list=IPTV.parseM3U('#EXTM3U\\n#EXTINF:-1,one\\nhttps://example.org/1\\nhttps://example.org/1','sub');
        if(list.length!==1 || list[0].name!=='one') throw Error('M3U');
        var show={start:new Date(Date.now()+50000), title:'test'};
        TVTools.remind(list[0],show);
        if(Store.get('reminders').length!==1) throw Error('reminder');
        TVTools.notify();
        if(Store.get('reminders').length) throw Error('notification');
        App.go('settings');
    }""")
    print('PASS profiles, M3U and programme reminder')
    page.evaluate("Nav.focus(Screens.settings.tabs.play)")
    import json
    version = json.loads((Path(__file__).resolve().parents[1] / 'package.json').read_text())['version']
    assert page.evaluate("TVUpdate.version()") == version
    assert page.locator('.settings').inner_text().count(version) >= 3
    if page.evaluate('!!window.__SOBHY_STORE'):
        assert page.locator('.settings').get_by_text('فحص تحديث التطبيق').count() == 0
        assert page.locator('.settings').get_by_text('ريموت الموبايل',exact=True).count() == 0
        assert page.evaluate('!Net.proxy && typeof PhoneRemote === "undefined"')
        print('PASS standalone version and direct mode')
    else:
        page.evaluate("""() => {
          window.originalJson = Net.json;
          Net.json = async url => url.includes('commits/main') ? {sha:'a'.repeat(40)} :
            {name:'sobhyiptv',version:TVUpdate.version()};
          TVUpdate.check();
        }""")
        page.get_by_text('نسختك محدثة').first.wait_for()
        page.evaluate("() => { Net.json = window.originalJson; }")
        print('PASS settings version and manual update check')
    def select(text):
        page.evaluate("Nav.focus(Screens.settings.tabs.content)")
        row = page.locator('.settings .row').filter(has_text=text).first
        row.wait_for(state='visible')
        row.evaluate('el=>Nav.focus(el)')
        page.keyboard.press('Enter')
    for n,label in [(2,'مشاهدة قناتين'),(4,'مشاهدة أربع')]:
        select(label)
        page.keyboard.press('Enter')
        page.wait_for_selector('#modal video')
        assert page.locator('#modal video').count() == n
        page.keyboard.press('Escape')
        page.wait_for_selector('#modal.hidden',state='attached')
        assert page.locator('#modal video[src]').count() == 0
    page.evaluate("""() => {
      Store.set('sub',{type:'xtream',server:'example.org'});
      Store.set('favorites',[{name:'Test',src:'sub',streamId:1}]);
      IPTV.shortEpg=function(){return Promise.resolve([{title:'Programme',start:new Date(Date.now()+600000)}])};
    }""")
    page.evaluate('''async () => {
      Store.set('progress',{'vod:33':{pos:125,dur:600,at:10,item:{playUrl:'private-url'}}});
      Store.set('watchlist',['movie:33']);
      var data=ViewerBackup.snapshot();
      if(JSON.stringify(data).includes('private-url')) throw Error('unexpected URL');
      Store.set('progress',{}); Store.set('watchlist',[]);
      IPTV.loadLive=()=>Promise.resolve({channels:[]});
      await ViewerBackup.restore(data);
      if(History.getProgress('vod:33').pos!==125 || History.continueList().length || Store.get('watchlist')[0]!=='movie:33') throw Error('restore');
      History.seriesState(1);
    }''')
    print('PASS viewer backup and position restore')
    select('دليل قنوات المفضلة')
    page.get_by_text('Programme').wait_for()
    page.keyboard.press('ArrowLeft')
    page.keyboard.press('Enter')
    assert page.evaluate("Store.get('reminders').length") == 1
    assert not errors, errors
    print('PASS multi video cleanup and guide navigation')
    page.keyboard.press('Escape')
    page.evaluate("""() => {
      if(TVTools.timestamp('20261225120000 +0200')!==Date.UTC(2026,11,25,10)) throw Error('UTC offset');
      var orig=Date.now, delta=0;
      Date.now=()=>orig()+delta;
      window.advance=()=>delta+=21000;
      window.attempts=0;
      window.webapis={avplay:{
        open(){attempts++}, setDisplayRect(){}, setListener(){}, prepareAsync(ok){ok()}, play(){},
        getState(){return 'PLAYING'}, getCurrentTime(){return 5000}, getDuration(){return 0},
        stop(){},close(){}
      }};
      Player.play({name:'Local test',url:'/test.mp4',key:'test'},{kind:'live'});
    }""")
    page.wait_for_function('attempts===1')
    page.wait_for_timeout(1300)
    page.evaluate('advance()')
    page.wait_for_function('attempts===2')
    page.evaluate('Player.close()')
    assert not errors, errors
    print('PASS XMLTV time zone and simulated stalled Samsung stream recovery')
    browser.close()
