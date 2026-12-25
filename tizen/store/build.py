"""Build a self-contained web widget directory, without signing or changing the checkout."""
from pathlib import Path
import argparse
import json
import re
import shutil
import xml.etree.ElementTree as ET

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]


def build(out):
    version = json.loads((ROOT / 'package.json').read_text(encoding='utf8'))['version']
    manifest = ET.parse(HERE / 'config.xml')
    manifest.getroot().set('version', version)
    ET.register_namespace('', 'http://www.w3.org/ns/widgets')
    ET.register_namespace('tizen', 'http://tizen.org/ns/widgets')
    if out.exists():
        raise SystemExit('Choose a new output folder. Refusing to overwrite: ' + str(out))
    if (ROOT / 'app') in out.parents:
        raise SystemExit('Choose an output outside app/')
    html = (ROOT / 'app/index.html').read_text(encoding='utf8')
    # The first inline block is the module updater. Never run it in a packaged release.
    html, count = re.subn(r'<script>\s*/\* Self-update\..*?</script>',
        '<script>window.__SOBHY_STORE = true; window.__SOBHY_STANDALONE = true;</script>', html, count=1, flags=re.S)
    if count != 1 or 'location.replace' in html:
        raise SystemExit('Unexpected module bootstrap')
    html = re.sub(r'\s*<script src="js/remote\.js[^"]*"></script>', '', html)
    out.mkdir(parents=True)
    for directory in ('js', 'fonts', 'vendor'):
        shutil.copytree(ROOT / 'app' / directory, out / directory,
                        ignore=shutil.ignore_patterns('remote.js', 'net.js', '.*'))
    settings = out / 'js/settings.js'
    head, marker, _ = settings.read_text(encoding='utf8').partition('if (!window.__SOBHY_STORE) TVUpdate.check =')
    if not marker:
        raise SystemExit('Unexpected update module')
    settings.write_text(head, encoding='utf8')
    shutil.copyfile(ROOT / 'app/brand.svg', out / 'brand.svg')
    shutil.copyfile(HERE / 'direct.js', out / 'js/net.js')
    shutil.copyfile(HERE / 'icon.png', out / 'icon.png')
    manifest.write(out / 'config.xml', encoding='UTF-8', xml_declaration=True)
    (out / 'index.html').write_text(html, encoding='utf8')
    for path in re.findall(r'<script src="([^"?]+)', html):
        if path != '$WEBAPIS/webapis/webapis.js' and not (out / path).is_file():
            raise SystemExit('Missing local script: ' + path)
    print('Unsigned TV widget', version, out)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('output', type=Path, help='new folder for the widget contents')
    build(parser.parse_args().output.resolve())
