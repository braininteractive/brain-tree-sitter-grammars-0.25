#!/bin/sh
# POSIX-style installer that bash also runs
set -e

PREFIX=${PREFIX:-/usr/local}
VERSION="1.2.3"
URL="https://example.com/releases/v${VERSION}/tool-$(uname -s | tr '[:upper:]' '[:lower:]')-$(uname -m).tar.gz"

if command -v curl >/dev/null 2>&1; then
  fetch() { curl -fsSL "$1" -o "$2"; }
elif command -v wget >/dev/null 2>&1; then
  fetch() { wget -qO "$2" "$1"; }
else
  echo "need curl or wget" >&2
  exit 1
fi

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM

fetch "$URL" "$tmp/tool.tar.gz"
tar -xzf "$tmp/tool.tar.gz" -C "$tmp"
install -m 0755 "$tmp/tool" "$PREFIX/bin/tool"

case "$SHELL" in
  */zsh) rc="$HOME/.zshrc" ;;
  */bash) rc="$HOME/.bashrc" ;;
  *) rc="$HOME/.profile" ;;
esac

if ! grep -q 'tool init' "$rc" 2>/dev/null; then
  printf '\n# added by installer\neval "$(tool init)"\n' >> "$rc"
fi

echo "installed tool ${VERSION} to ${PREFIX}/bin"
