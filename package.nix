# SPDX-License-Identifier: AGPL-3.0-or-later
# Chord Snap. Copyright (C) 2026 Carol and Josh (jhdrummer3).
{ lib, stdenv, gjs, gtk3, gobject-introspection, wrapGAppsHook3, gst_all_1, at-spi2-core
, gsettings-desktop-schemas, python3, espeak-ng, procps }:

stdenv.mkDerivation {
  pname = "chord-snap";
  version = "1.0.0";
  src = lib.cleanSource ./.;
  nativeBuildInputs = [ wrapGAppsHook3 gobject-introspection ];
  buildInputs = [ gjs gtk3 at-spi2-core gsettings-desktop-schemas
    gst_all_1.gstreamer gst_all_1.gst-plugins-base gst_all_1.gst-plugins-good ];
  dontBuild = true;
  installPhase = ''
    runHook preInstall
    d=$out/share/chord-snap
    mkdir -p $d/www $d/linux $out/bin
    cp www/theory.js www/synth.js www/library.js www/snap.js $d/www/
    cp linux/main.js linux/speak_helper.py linux/app_voices.py $d/linux/
    cat > $out/bin/chord-snap <<SH
    #!${stdenv.shell}
    exec ${gjs}/bin/gjs $d/linux/main.js "\$@"
    SH
    chmod +x $out/bin/chord-snap
    install -Dm644 data/org.sona.ChordSnap.desktop $out/share/applications/org.sona.ChordSnap.desktop
    install -Dm644 data/org.sona.ChordSnap.svg $out/share/icons/hicolor/scalable/apps/org.sona.ChordSnap.svg
    runHook postInstall
  '';
  preFixup = ''
    gappsWrapperArgs+=(--prefix PATH : ${lib.makeBinPath [ python3 espeak-ng procps gjs ]})
  '';
  meta = {
    description = "Chord Snap: build chords and loops with the arrow keys, copy and paste them, and train your ear";
    license = lib.licenses.agpl3Plus;
    mainProgram = "chord-snap";
    platforms = lib.platforms.linux;
  };
}
