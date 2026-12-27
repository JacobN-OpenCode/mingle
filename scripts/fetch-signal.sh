#!/bin/sh
# Downloads the latest Signal for Mac, checks its hash and unzips it into $1.
set -eu
base=https://updates.signal.org/desktop
work=$(mktemp -d)
curl -fsS "$base/latest-mac.yml" -o "$work/latest.yml"
file=$(grep -o 'signal-desktop-mac-arm64-[0-9.]*\.zip' "$work/latest.yml" | head -1)
want=$(grep -A1 "url: $file" "$work/latest.yml" | awk '/sha512/ {print $2}')
curl -fsS "$base/$file" -o "$work/signal.zip"
got=$(openssl dgst -sha512 -binary "$work/signal.zip" | base64 | tr -d '\n')
if [ -z "$want" ] || [ "$want" != "$got" ]; then echo "Hash mismatch for $file" >&2; exit 1; fi
if command -v ditto >/dev/null; then ditto -xk "$work/signal.zip" "$1"; else unzip -q "$work/signal.zip" -d "$1"; fi
