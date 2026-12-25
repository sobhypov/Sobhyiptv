"""Play a synthetic silent channel from a packaged widget. All HTTPS responses are fixtures."""
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from shutil import which
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

root = Path(sys.argv[1]).resolve()
screens = Path(sys.argv[2]) if len(sys.argv) > 2 else None
if screens:
    screens.mkdir(parents=True, exist_ok=True)
errors, unexpected = [], []
cors = {'Access-Control-Allow-Origin':'*'}
source = 'https://fixture.invalid/'
activated = False

def route(r):
    global activated
    url = r.request.url
    if url.startswith('https://widget.invalid/'):
        path = (root/urlsplit(url).path.lstrip('/')).resolve()
        if root in path.parents and path.is_file():
            return r.fulfill(path=path)
        return r.abort()
    if urlsplit(url).hostname in ('127.0.0.1','localhost','api.github.com'):
        unexpected.append(urlsplit(url).hostname)
    if '/rest/v1/rpc/' in url:
        fn = url.split('/')[-1]
        if fn == 'device_activate':
            activated = True
        payload = {'device_register':{'id':'test-tv'},
                   'device_sync':{'now':'2026-01-01T00:00:00Z','license':{'state':'active' if activated else 'none'}},
                   'device_activate':{'ok':True}}
        return r.fulfill(json=payload[fn], headers=cors)
    if url == source + 'live.m3u':
        return r.fulfill(body='#EXTM3U\n#EXTINF:-1,Test channel\n'+source+'test.webm\n',headers=cors)
    if url == source + 'test.webm':
        return r.fulfill(path=clip,content_type='video/webm',headers=cors)
    r.abort()

with TemporaryDirectory() as tmp, sync_playwright() as pw:
    clip = Path(tmp)/'test.webm'
    subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','testsrc2=size=640x360:rate=24',
                    '-t','5','-an','-c:v','libvpx','-deadline','realtime',str(clip)],check=True)
    browser = pw.chromium.launch(executable_path=which('chromium'))
    page = browser.new_page(viewport={'width':1920,'height':1080})
    page.set_default_timeout(8000)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('**/*', route)
    page.goto('https://widget.invalid/index.html')
    page.wait_for_function("document.querySelector('#cloud-lock')?.innerText.includes('TESTTV')")
    for digit in '123456789012':
        page.keyboard.press(digit)
    page.wait_for_function("Cloud.state()==='ok' && !document.querySelector('#cloud-lock')")
    def shot(name):
        if screens:
            page.locator('#toast').wait_for(state='hidden')
            page.wait_for_timeout(650)
            page.screenshot(path=screens/(name+'.png'),animations='disabled')
    page.evaluate("App.go('settings')")
    page.wait_for_selector('.set-tabs')
    assert page.evaluate("document.querySelector('.brand img').naturalWidth>0")
    for tab in ['family','content','play']:
        page.evaluate('(t)=>Nav.focus(Screens.settings.tabs[t])',tab)
        shot(tab)
    page.evaluate("App.go('account')")
    page.wait_for_selector('.acc-go')
    assert page.locator('.acc-qr').count()==0
    shot('account')
    page.evaluate("Nav.focus(document.querySelectorAll('.seg-b')[1])")
    page.keyboard.press('Enter')
    page.wait_for_function("Screens.account.fields.url !== undefined")
    page.evaluate("(url)=>{Screens.account.fields.url.input.value=url; Nav.focus(document.querySelector('.acc-go'))}",source+'live.m3u')
    page.keyboard.press('Enter')
    page.wait_for_function("IPTV.live?.channels.length===1 && !document.querySelector('#modal').classList.contains('hidden')")
    page.wait_for_timeout(150)
    page.keyboard.press('Enter')
    page.wait_for_function("document.querySelector('#modal').classList.contains('hidden')")
    page.evaluate("Player.play(IPTV.live.channels[0],{kind:'live'})")
    page.wait_for_function("Array.from(document.querySelectorAll('video')).some(v=>!v.paused && v.currentTime>0.5)")
    page.keyboard.press('Escape')
    page.wait_for_function('!Player.isOpen()')
    assert not errors,errors
    assert not unexpected,unexpected
    print('PASS packaged assets on simulated HTTPS origin, simulated activation, M3U form, real WebM playback, Back, no loopback or GitHub updater')
    browser.close()
