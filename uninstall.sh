#!/bin/sh
# Uninstalls Mingle on Mac, and asks before deleting its chats:
#   curl -fsSL https://raw.githubusercontent.com/hippogriff101/mingle/main/uninstall.sh | sh
set -eu

main() {
  app=/Applications/Mingle.app
  chats="$HOME/Library/Application Support/mingle"

  [ "$(uname)" = Darwin ] || { echo 'This is for Mac. On Windows, use uninstall.ps1.' >&2; exit 1; }
  if [ ! -e "$app" ] && [ ! -e "$chats" ]; then echo 'Mingle is not installed.'; exit 0; fi
  if pgrep -f 'ingle\.app/Contents/MacOS/mingle' >/dev/null; then
    echo 'Mingle was not uninstalled. It is open, so quit it, then try again.' >&2
    exit 1
  fi

  rm -rf "$app"
  echo 'Mingle is uninstalled.'

  if [ -e "$chats" ]; then
    answer=${MINGLE_DELETE_CHATS:-}
    # This script is the standard input, so ask the terminal directly.
    if [ -z "$answer" ] && (: </dev/tty) 2>/dev/null; then
      printf "Delete Mingle's copy of your chats and settings too? Your phone and the official Signal app keep theirs. (y/N) " >/dev/tty
      read -r answer </dev/tty || answer=
    fi
    case "$answer" in
      [Yy] | [Yy][Ee][Ss])
        rm -rf "$chats"
        security delete-generic-password -s 'mingle Safe Storage' >/dev/null 2>&1 || true
        echo "Mingle's chats and settings are deleted."
        ;;
      *) echo 'Your chats and settings are kept for if you install Mingle again.' ;;
    esac
  fi
  echo 'To unlink Mingle, open Signal on your phone and go to Settings > Linked devices.'
}

# Nothing runs until the whole script has arrived.
main
