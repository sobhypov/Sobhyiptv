"""Render the shared vector mark to package icons with Chromium."""
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[2]
svg = (root / 'app/brand.svg').read_text(encoding='utf8')
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which('chromium'))
    page = browser.new_page()
    page.set_content('<style>body{margin:0;background:#10131c;display:grid;height:100vh;place-items:center}svg{height:80vh}</style>'+svg)
    for target,size in [('tizen/icon.png',512),('tizen/store/icon.png',192)]:
        page.set_viewport_size({'width':size,'height':size})
        page.screenshot(path=root/target)
    browser.close()
