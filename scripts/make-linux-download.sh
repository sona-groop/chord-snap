#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Carol and Josh (jhdrummer3).
# Builds the Linux download for a release: dist/ChordSnap-Linux.tar.gz
# dist/ChordSnap-Linux-Installer.sh, and the web version, dist/ChordSnap-Web.zip.
#   bash scripts/make-linux-download.sh [TAG]     (default: the newest tag)
# The download holds the app's code from TAG. The starter "chord-snap" at the top runs it.
set -euo pipefail
cd "$(dirname "$0")/.."
TAG=${1:-$(git describe --tags --abbrev=0)}
OUT=dist; mkdir -p "$OUT"
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
git archive --prefix=ChordSnap/ "$TAG" | tar x -C "$W"
# Only the starter and the .sh scripts may be marked as programs.
find "$W/ChordSnap" -type f -exec chmod a-x {} +
chmod +x "$W/ChordSnap/chord-snap" "$W/ChordSnap"/scripts/*.sh
tar czf "$OUT/ChordSnap-Linux.tar.gz" --owner=0 --group=0 --sort=name -C "$W" ChordSnap
cp scripts/linux-installer.sh "$OUT/ChordSnap-Linux-Installer.sh"
(cd "$W/ChordSnap/www" && zip -qr - .) > "$OUT/ChordSnap-Web.zip"
echo "Made $OUT/ChordSnap-Web.zip, $OUT/ChordSnap-Linux.tar.gz and $OUT/ChordSnap-Linux-Installer.sh from $TAG."
