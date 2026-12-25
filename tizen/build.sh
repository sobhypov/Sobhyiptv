#!/bin/sh
# Builds the folder of the standalone Samsung TV app (unsigned) in dist/SobhyIPTV.
# Sign and pack it with Tizen Studio's CLI:  tizen package -t wgt -s <certificate profile> -- dist/SobhyIPTV
set -e
here=$(cd "$(dirname "$0")" && pwd)
out="$here/../dist/SobhyIPTV"
rm -rf "$here/../dist"
mkdir -p "$out/service"
cp "$here/config.xml" "$here/index.html" "$here/icon.png" "$out/"
cp -R "$here/../app" "$out/app"
cp "$here/../service/service.js" "$here/service/tizen-entry.js" "$out/service/"
echo "built $out"
