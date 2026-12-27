# Installs or updates Mingle on Windows:
#   irm https://raw.githubusercontent.com/hippogriff101/mingle/main/install.ps1 | iex
& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue' # The progress bar makes downloads much slower.
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $api = if ($env:MINGLE_API) { $env:MINGLE_API } else { 'https://api.github.com/repos/hippogriff101/mingle/releases/latest' }
  $folder = Join-Path ([IO.Path]::GetTempPath()) "mingle-install-$([guid]::NewGuid())"

  try {
    if ($env:OS -ne 'Windows_NT') { throw 'This is for Windows. On Mac, use install.sh.' }
    if ('ARM64' -in $env:PROCESSOR_ARCHITECTURE, $env:PROCESSOR_ARCHITEW6432) { throw 'Mingle does not support Windows on ARM yet.' }

    $release = Invoke-RestMethod $api -UseBasicParsing
    $file = $release.assets | Where-Object { $_.name -match '^Mingle-Setup-[\d.]+\.exe$' } | Select-Object -First 1
    if (-not $file) { throw 'The latest release has no Windows installer.' }

    Write-Host "Downloading Mingle $($release.tag_name)..."
    New-Item -ItemType Directory $folder | Out-Null
    $setup = Join-Path $folder $file.name
    Invoke-WebRequest $file.browser_download_url -OutFile $setup -UseBasicParsing
    if ("sha256:$((Get-FileHash $setup -Algorithm SHA256).Hash)" -ne $file.digest) { throw 'The download is damaged. Try again.' }

    Write-Host 'Installing...'
    $code = (Start-Process $setup '/S' -Wait -PassThru).ExitCode
    if ($code -eq 2) { throw 'Mingle is open. Quit it, including from the tray next to the clock, then try again.' }
    if ($code -ne 0) { throw "The installer stopped with code $code." }

    if (Test-Path "$env:LOCALAPPDATA\Programs\signal-desktop\resources\app.asar") {
      Write-Host 'Mingle is installed. You can find it in the Start menu.' -ForegroundColor Green
      Start-Process "$env:LOCALAPPDATA\Programs\Mingle\mingle.exe"
    } else {
      Write-Host 'Mingle is installed, but it needs the official Signal Desktop too: https://signal.org/download' -ForegroundColor Yellow
    }
  } catch {
    Write-Host "Mingle was not installed. $($_.Exception.Message)" -ForegroundColor Red
  } finally {
    Remove-Item $folder -Recurse -Force -ErrorAction SilentlyContinue
  }
}
