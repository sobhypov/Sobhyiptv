"""Run next to the prepared SobhyIPTV folder on the signing computer."""
from pathlib import Path
import argparse
import shutil
import subprocess
import zipfile
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parent
parser = argparse.ArgumentParser()
parser.add_argument('profile', help='Samsung certificate profile name from Certificate Manager')
parser.add_argument('--widget', type=Path, default=root/'SobhyIPTV')
parser.add_argument('--cli', default='tizen')
args = parser.parse_args()
cli = shutil.which(args.cli)
if not cli:
    raise SystemExit('Install Tizen Studio CLI. Add tools/ide/bin to PATH or specify --cli.')
source = args.widget.resolve()
manifest = ET.parse(source/'config.xml').getroot()
if manifest.find('{http://tizen.org/ns/widgets}service') is not None or not (source/'brand.svg').is_file():
    raise SystemExit('Use the standalone store build folder.')
if list(source.glob('*.wgt')):
    raise SystemExit('Move existing WGT files out of the widget folder before signing.')
if any(p.suffix.lower() in ('.p12','.pem','.pfx','.key') for p in source.rglob('*')):
    raise SystemExit('Remove private keys from the widget directory.')
subprocess.run([cli,'package','-t','wgt','-s',args.profile,'--',str(source)],check=True,cwd=source.parent)
packages = list(source.glob('*.wgt'))
if len(packages) != 1:
    raise SystemExit('Check the CLI output for the generated package location.')
with zipfile.ZipFile(packages[0]) as z:
    missing = {'index.html','config.xml','brand.svg','author-signature.xml','signature1.xml'} - set(z.namelist())
    if missing or z.testzip():
        raise SystemExit('Invalid ZIP or missing package files: ' + ', '.join(sorted(missing)))
print('WGT created. Verify signatures with Samsung tools and test on TV:',packages[0])
