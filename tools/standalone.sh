#!/bin/sh
set -eu

blood=$(command -v "$1")
curl=$2
openssl=$3
out=$PWD/${4%/}
mkdir -p "$out"

# Blood resolves lib_dirs inside the package. Stage a fresh workspace so a
# standalone build can never change linkage for normal builds or tests.
work=$(mktemp -d "$out/work.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
cp -R apps pkg workspace.blood "$work/"
native=$work/pkg/native
cp tools/standalone/package.blood "$native/"
mkdir "$native/vendor"
cp "$curl/lib/.libs/libcurl.a" "$native/vendor/libdptcurl.a"
cp "$openssl/lib/libssl.a" "$native/vendor/libdptssl.a"
cp "$openssl/lib/libcrypto.a" "$native/vendor/libdptcrypto.a"
cp -R "$curl/include/curl" "$native/vendor/"
cp "$curl/COPYING" "$out/LICENSE.curl"
cp "$openssl/LICENSE.txt" "$out/LICENSE.openssl"

# Homebrew archives can produce one deployment-target warning per object.
cd "$work"
"$blood" build --release dpt.main -o "$out/dpt" 2>"$out/link.log" || {
    tail -30 "$out/link.log" >&2
    exit 1
}
if [ -s "$out/link.log" ]; then
    awk '!/was built for newer/ || !seen++' "$out/link.log" >&2
    echo "Linker diagnostics in $out/link.log" >&2
fi
