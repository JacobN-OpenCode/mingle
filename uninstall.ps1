# Uninstalls Mingle on Windows, and asks before deleting its chats:
#   irm https://raw.githubusercontent.com/hippogriff101/mingle/main/uninstall.ps1 | iex
& {
  $ErrorActionPreference = 'Stop'
  $folder = "$env:LOCALAPPDATA\Programs\Mingle"
  $chats = "$env:APPDATA\mingle"

  try {
    if (-not ((Test-Path $folder) -or (Test-Path $chats))) { return Write-Host 'Mingle is not installed.' }
    if (Get-Process mingle -ErrorAction SilentlyContinue) { throw 'Mingle is open. Quit it, including from the tray next to the clock, then try again.' }

    if (Test-Path "$folder\Uninstall.exe") {
      Write-Host 'Uninstalling...'
      Start-Process "$folder\Uninstall.exe" '/S' -Wait
      # The uninstaller carries on from a temporary copy of itself.
      for ($i = 0; $i -lt 120 -and (Test-Path $folder); $i++) { Start-Sleep -Milliseconds 500 }
      if (Test-Path $folder) { throw 'Some files could not be deleted. Restart your PC, then try again.' }
    }
    Write-Host 'Mingle is uninstalled.' -ForegroundColor Green

    if (Test-Path $chats) {
      $answer = $env:MINGLE_DELETE_CHATS
      if (-not $answer) { try { $answer = Read-Host "Delete Mingle's copy of your chats and settings too? Your phone and the official Signal app keep theirs. (y/N)" } catch {} }
      if ($answer -match '^\s*y(es)?\s*$') {
        Remove-Item $chats -Recurse -Force
        Write-Host "Mingle's chats and settings are deleted."
      } else {
        Write-Host 'Your chats and settings are kept for if you install Mingle again.'
      }
    }
    Write-Host 'To unlink Mingle, open Signal on your phone and go to Settings > Linked devices.'
  } catch {
    Write-Host "Mingle was not fully uninstalled. $($_.Exception.Message)" -ForegroundColor Red
  }
}
