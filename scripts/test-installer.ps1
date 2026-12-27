# Installs, checks, updates and uninstalls Mingle. It deletes Mingle's chats, so it only runs on GitHub.
$ErrorActionPreference = 'Stop'
if (-not $env:GITHUB_ACTIONS) { throw 'This deletes Mingle and its chats, so it only runs on GitHub.' }

function Assert($ok, $what) { if (-not $ok) { throw "Failed: $what" }; Write-Host "ok: $what" }
function Invoke-Setup($file, $arguments) { (Start-Process $file $arguments -Wait -PassThru).ExitCode }

$setup = (Get-Item out-release\Mingle-Setup-*.exe).FullName
$folder = "$env:LOCALAPPDATA\Programs\Mingle"
$profileFolder = "$env:APPDATA\mingle"
$shortcut = "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Mingle.lnk"
$entry = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Mingle'
$links = 'HKCU:\Software\Classes\mingle'

# Signal, checked against its published hash.
$base = 'https://updates.signal.org/desktop'
$latest = (Invoke-WebRequest "$base/latest.yml" -UseBasicParsing).Content
if ($latest -is [byte[]]) { $latest = [Text.Encoding]::UTF8.GetString($latest) }
if ($latest -notmatch 'url: (signal-desktop-win-x64-[\d.]+\.exe)\s+sha512: (\S+)') { throw 'Could not read the latest Signal version' }
$name, $want = $Matches[1], $Matches[2]
$ProgressPreference = 'SilentlyContinue'
Invoke-WebRequest "$base/$name" -OutFile "$env:RUNNER_TEMP\$name" -UseBasicParsing
$hash = (Get-FileHash "$env:RUNNER_TEMP\$name" -Algorithm SHA512).Hash
$got = [Convert]::ToBase64String([byte[]]($hash -split '(..)' -ne '' | ForEach-Object { [Convert]::ToByte($_, 16) }))
Assert ($got -eq $want) "Signal's hash matches"
[void](Invoke-Setup "$env:RUNNER_TEMP\$name" '/S')
Assert (Test-Path "$env:LOCALAPPDATA\Programs\signal-desktop\resources\app.asar") 'Signal is installed'

# The command from the README, in the PowerShell that comes with Windows.
$server = Start-Process node scripts/fake-release.mjs -PassThru
Start-Sleep 2
function Invoke-Command-Line($release) {
  $env:MINGLE_API = "http://127.0.0.1:8099/$release"
  powershell -NoProfile -Command 'irm http://127.0.0.1:8099/install.ps1 | iex' | Out-String
  Remove-Item Env:MINGLE_API
}
$said = Invoke-Command-Line 'bad'
Assert (($said -match 'damaged') -and -not (Test-Path $folder)) 'the install command refuses a damaged download'
$said = Invoke-Command-Line 'good'
Assert ($said -match 'Mingle is installed') 'the install command works'
Assert (Get-Process mingle -ErrorAction SilentlyContinue) 'the install command opens Mingle'
$said = Invoke-Command-Line 'good'
Assert ($said -match 'Mingle is open') 'the install command stops while Mingle is open'
taskkill /IM mingle.exe /T /F | Out-Null
Start-Sleep 2
Assert (-not (Get-ChildItem ([IO.Path]::GetTempPath()) -Filter 'mingle-install-*')) 'the install command cleans up'
Remove-Item $links -Recurse -ErrorAction SilentlyContinue
Assert ((Test-Path "$folder\mingle.exe") -and (Test-Path $shortcut) -and (Test-Path $entry)) 'program, shortcut and uninstall entry exist'

$env:MINGLE_CHECK = "$env:RUNNER_TEMP\check"
$check = Start-Process "$folder\mingle.exe" -PassThru -RedirectStandardOutput check.log -RedirectStandardError check.err
[void]$check.Handle
if (-not $check.WaitForExit(90000)) { taskkill /PID $check.Id /T /F }
Get-Content check.log, check.err | Select-String '\[mingle\]|notification clicks' | Out-Host
Assert ($check.ExitCode -eq 0) 'the installed Mingle passes its checks'
Remove-Item Env:MINGLE_CHECK

# A normal start, so it registers with Windows. The installer must refuse to touch it while it's open.
$app = Start-Process "$folder\mingle.exe" -PassThru
for ($i = 0; $i -lt 60 -and -not (Test-Path $links); $i++) { Start-Sleep -Milliseconds 500 }
Assert (Test-Path $links) 'Mingle registers its notification links'
Assert ((Invoke-Setup $setup '/S') -eq 2) 'the installer stops while Mingle is open'
Assert (Test-Path "$folder\resources\app\main.cjs") 'the open Mingle is untouched'
taskkill /PID $app.Id /T /F | Out-Null
Start-Sleep 2

Set-Content "$folder\old-file.txt" 'left over'
Assert ((Invoke-Setup $setup '/S') -eq 0) 'Mingle updates'
Assert (-not (Test-Path "$folder\old-file.txt")) 'updating clears old files'
Assert (Test-Path $profileFolder) 'updating keeps chats'

# A real update, started from inside the open Mingle.
Set-Content "$folder\old-file.txt" 'left over'
$env:MINGLE_CHECK = "$env:RUNNER_TEMP\check-update"
$env:MINGLE_CHECK_UPDATE = $setup
$old = Start-Process "$folder\mingle.exe" -PassThru
Remove-Item Env:MINGLE_CHECK, Env:MINGLE_CHECK_UPDATE
if (-not $old.WaitForExit(120000)) { throw 'Failed: Mingle closes to update' }
for ($i = 0; $i -lt 240 -and ((Test-Path "$folder\old-file.txt") -or -not (Get-Process mingle -ErrorAction SilentlyContinue)); $i++) { Start-Sleep -Milliseconds 500 }
Assert (-not (Test-Path "$folder\old-file.txt")) 'Mingle updates itself'
Assert (Get-Process mingle -ErrorAction SilentlyContinue) 'Mingle opens again after updating'
taskkill /IM mingle.exe /T /F | Out-Null
Start-Sleep 2

# The uninstaller restarts itself from a temporary folder, so wait for the program to go.
function Uninstall($arguments) {
  Start-Process "$folder\Uninstall.exe" $arguments -Wait
  for ($i = 0; $i -lt 60 -and (Test-Path $folder); $i++) { Start-Sleep -Milliseconds 500 }
  Start-Sleep 2
}
Uninstall '/S'
Assert (-not (Test-Path $folder)) 'uninstalling removes the program'
Assert (-not ((Test-Path $shortcut) -or (Test-Path $entry) -or (Test-Path $links))) 'uninstalling removes the shortcut and registry entries'
Assert (Test-Path $profileFolder) 'uninstalling keeps chats'

[void](Invoke-Setup $setup '/S')
Uninstall '/S /purge'
Assert (-not (Test-Path $profileFolder)) '/purge deletes chats'

# The uninstall command from the README. Without a person to ask, it must keep chats.
function Invoke-Uninstall-Line { powershell -NoProfile -NonInteractive -Command 'irm http://127.0.0.1:8099/uninstall.ps1 | iex' | Out-String }
Assert ((Invoke-Uninstall-Line) -match 'not installed') 'the uninstall command notices when there is nothing to remove'
[void](Invoke-Command-Line 'good')
for ($i = 0; $i -lt 60 -and -not (Test-Path "$profileFolder\mingle.json"); $i++) { Start-Sleep -Milliseconds 500 }
Assert ((Invoke-Uninstall-Line) -match 'Mingle is open') 'the uninstall command stops while Mingle is open'
Assert (Test-Path "$folder\mingle.exe") 'the open Mingle is still installed'
taskkill /IM mingle.exe /T /F | Out-Null
Start-Sleep 2
Assert ((Invoke-Uninstall-Line) -match 'chats and settings are kept') 'the uninstall command keeps chats unless told otherwise'
Assert (-not ((Test-Path $folder) -or (Test-Path $shortcut) -or (Test-Path $entry) -or (Test-Path $links))) 'the uninstall command removes everything else'
Assert (Test-Path "$profileFolder\mingle.json") 'the chats are still there'
$env:MINGLE_DELETE_CHATS = 'y'
[void](Invoke-Uninstall-Line)
Assert (-not (Test-Path $profileFolder)) 'the uninstall command deletes chats when told to'
Stop-Process $server
Assert (Test-Path "$env:LOCALAPPDATA\Programs\signal-desktop\Signal.exe") 'the official Signal is untouched'

# Closing programs can leave an error code behind.
exit 0
