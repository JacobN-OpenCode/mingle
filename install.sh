#!/bin/sh
# Installs or updates Mingle on Mac:
#   curl -fsSL https://raw.githubusercontent.com/hippogriff101/mingle/main/install.sh | sh
set -eu

main() {
  api=${MINGLE_API:-https://api.github.com/repos/hippogriff101/mingle/releases/latest}
  app=/Applications/Mingle.app
  new=/Applications/.Mingle-new.app
  work=$(mktemp -d)
  trap 'hdiutil detach "$work/disk" -quiet 2>/dev/null || true; rm -rf "$work" "$new"' EXIT
  fail() { echo "Mingle was not installed. $1" >&2; exit 1; }

  [ "$(uname)" = Darwin ] || fail 'This is for Mac. On Windows, use install.ps1.'
  [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = 1 ] || fail 'Mingle only supports Macs with Apple silicon for now.'
  [ -w /Applications ] || fail 'Your account cannot add apps to Applications.'
  if pgrep -f "^$app/" >/dev/null; then fail 'Mingle is open. Quit it, then try again.'; fi

  curl -fsSL "$api" -o "$work/release.json" || fail 'Could not reach GitHub.'
  # Prints the version, checksum and address of the disk image.
  osascript -l JavaScript - "$work/release.json" >"$work/file" <<'JS' || fail 'The latest release has no Mac download.'
function run([path]) {
  ObjC.import('Foundation');
  const text = $.NSString.stringWithContentsOfFileEncodingError(path, $.NSUTF8StringEncoding, null).js;
  const { tag_name, assets } = JSON.parse(text);
  const { digest, browser_download_url } = assets.find(({ name }) => /^Mingle-[\d.]+-arm64\.dmg$/.test(name));
  return [tag_name, digest, browser_download_url].join('\n');
}
JS
  version=$(sed -n 1p "$work/file")
  digest=$(sed -n 2p "$work/file")
  url=$(sed -n 3p "$work/file")

  echo "Downloading Mingle $version..."
  curl -fsSL "$url" -o "$work/mingle.dmg" || fail 'The download failed. Try again.'
  [ "sha256:$(shasum -a 256 "$work/mingle.dmg" | cut -d' ' -f1)" = "$digest" ] || fail 'The download is damaged. Try again.'

  echo 'Installing...'
  hdiutil attach "$work/mingle.dmg" -mountpoint "$work/disk" -nobrowse -readonly -quiet || fail 'Could not open the download.'
  rm -rf "$new"
  ditto "$work/disk/Mingle.app" "$new"
  codesign --verify --deep --strict "$new" || fail 'The app is damaged.'
  rm -rf "$app"
  mv "$new" "$app"

  if [ -d /Applications/Signal.app ]; then
    echo 'Mingle is installed. You can find it in Applications.'
    open "$app"
  else
    echo 'Mingle is installed, but it needs the official Signal Desktop too: https://signal.org/download'
  fi
}

# Nothing runs until the whole script has arrived.
main
