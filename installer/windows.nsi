; Builds Mingle-Setup.exe. Run by: npm run installer
Unicode true
ManifestDPIAware true
RequestExecutionLevel user
!include MUI2.nsh
!include LogicLib.nsh
!include FileFunc.nsh

!define FOLDER "$LOCALAPPDATA\Programs\Mingle"
!define UNINSTALL "Software\Microsoft\Windows\CurrentVersion\Uninstall\Mingle"
!define LINKS "Software\Classes\mingle"

Name "Mingle"
OutFile "${OUT}"
BrandingText "Mingle ${VERSION}, an unofficial mod for Signal Desktop"
!ifdef FAST ; Bigger, but much quicker to build. Used for tests.
  SetCompressor zlib
!else
  SetCompressor /SOLID lzma
!endif
VIProductVersion "${VERSION}.0"
VIAddVersionKey ProductName "Mingle"
VIAddVersionKey CompanyName "Freddie Yershon"
VIAddVersionKey FileDescription "Mingle installer"
VIAddVersionKey FileVersion "${VERSION}"
VIAddVersionKey ProductVersion "${VERSION}"
VIAddVersionKey LegalCopyright "AGPL-3.0"

!define MUI_ICON "${SOURCE}\resources\app\brand\icon.ico"
!define MUI_UNICON "${SOURCE}\resources\app\brand\icon.ico"
!define MUI_WELCOMEPAGE_TEXT "Mingle is an unofficial mod for Signal Desktop, made by Freddie Yershon. It isn't made, endorsed or supported by Signal.$\r$\n$\r$\nYou also need the official Signal Desktop app. Mingle uses it, but never changes it."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\mingle.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE English

Var Updating

; Windows won't open a running program for writing.
!macro waitForClose
  ${DoWhile} ${FileExists} "$INSTDIR\mingle.exe"
    ClearErrors
    FileOpen $0 "$INSTDIR\mingle.exe" a
    ${IfNot} ${Errors}
      FileClose $0
      ${ExitDo}
    ${EndIf}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Mingle is open. Quit it, including from the tray next to the clock, then try again." /SD IDCANCEL IDRETRY +3
    SetErrorLevel 2
    Quit
  ${Loop}
!macroend

; Both of these delete the whole folder, so it can't be changed.
Function .onInit
  StrCpy $INSTDIR "${FOLDER}"
FunctionEnd
Function un.onInit
  StrCpy $INSTDIR "${FOLDER}"
FunctionEnd

Section
  ; Mingle runs this with /update, then closes itself.
  StrCpy $Updating 0
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/update" $1
  ${IfNot} ${Errors}
    StrCpy $Updating 1
    ${For} $1 1 120
      ClearErrors
      FileOpen $0 "$INSTDIR\mingle.exe" a
      ${IfNot} ${Errors}
        FileClose $0
        ${ExitFor}
      ${EndIf}
      Sleep 500
    ${Next}
  ${EndIf}

  !insertmacro waitForClose
  RMDir /r "$INSTDIR"
  SetOutPath "$INSTDIR"
  File /r "${SOURCE}\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  ; Mingle finishes setting this up the first time it starts.
  CreateShortcut "$SMPROGRAMS\Mingle.lnk" "$INSTDIR\mingle.exe" "" "$INSTDIR\resources\app\brand\icon.ico"

  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegStr HKCU "${UNINSTALL}" DisplayName "Mingle"
  WriteRegStr HKCU "${UNINSTALL}" DisplayVersion "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL}" DisplayIcon "$INSTDIR\mingle.exe"
  WriteRegStr HKCU "${UNINSTALL}" Publisher "Freddie Yershon"
  WriteRegStr HKCU "${UNINSTALL}" URLInfoAbout "https://github.com/hippogriff101/mingle"
  WriteRegStr HKCU "${UNINSTALL}" UninstallString '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINSTALL}" QuietUninstallString '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINSTALL}" EstimatedSize $0
  WriteRegDWORD HKCU "${UNINSTALL}" NoModify 1
  WriteRegDWORD HKCU "${UNINSTALL}" NoRepair 1

  ${If} $Updating == 1
    Exec '"$INSTDIR\mingle.exe"'
  ${EndIf}
SectionEnd

Section Uninstall
  !insertmacro waitForClose
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNINSTALL}"

  ; Leave these if they belong to a copy of Mingle run from source.
  ReadRegStr $0 HKCU "${LINKS}\shell\open\command" ""
  StrLen $1 '"$INSTDIR\mingle.exe"'
  StrCpy $1 $0 $1
  ${If} $0 == ""
  ${OrIf} $1 == '"$INSTDIR\mingle.exe"'
    Delete "$SMPROGRAMS\Mingle.lnk"
    DeleteRegKey HKCU "${LINKS}"
    DeleteRegKey HKCU "Software\Classes\AppUserModelId\dev.mingle.app"
  ${EndIf}

  ; Chats are only deleted if asked for: by the person, or with /purge.
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/purge" $1
  ${If} ${Errors}
    MessageBox MB_YESNO|MB_DEFBUTTON2|MB_ICONQUESTION "Delete Mingle's copy of your chats and settings too?$\r$\n$\r$\nYour phone and the official Signal app keep theirs." /SD IDNO IDNO done
  ${EndIf}
  RMDir /r "$APPDATA\mingle"
  MessageBox MB_OK|MB_ICONINFORMATION "To finish, open Signal on your phone, go to Settings > Linked devices and remove Mingle." /SD IDOK
  done:
SectionEnd
