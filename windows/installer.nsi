; SPDX-License-Identifier: AGPL-3.0-or-later
; Copyright (C) 2026 Carol and Josh (jhdrummer3).
Unicode true
!include "MUI2.nsh"
Name "Chord Snap"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\Chord Snap"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define UKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\ChordSnap"
!define MUI_ICON "${SRC}/resources/app/icon.ico"
!insertmacro MUI_PAGE_LICENSE "${SRC}/LICENSE-CHORD-SNAP.txt"
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\ChordSnap.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
Section
  SetOutPath "$INSTDIR"
  File /r "${SRC}/*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Chord Snap.lnk" "$INSTDIR\ChordSnap.exe" "" "$INSTDIR\resources\app\icon.ico"
  CreateShortcut "$DESKTOP\Chord Snap.lnk" "$INSTDIR\ChordSnap.exe" "" "$INSTDIR\resources\app\icon.ico"
  WriteRegStr HKCU "${UKEY}" "DisplayName" "Chord Snap"
  WriteRegStr HKCU "${UKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall"
  Delete "$SMPROGRAMS\Chord Snap.lnk"
  Delete "$DESKTOP\Chord Snap.lnk"
  RMDir /r "$LOCALAPPDATA\Programs\Chord Snap"
  DeleteRegKey HKCU "${UKEY}"
SectionEnd
