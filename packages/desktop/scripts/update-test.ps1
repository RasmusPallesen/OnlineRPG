# Prøver hele vejen på Windows: installér en gammel version, lad den finde en ny, luk den, og se at den nye er på plads.
# Køres før hver udgivelse, for en klient, der ikke kan opdatere sig selv, kan heller ikke få en rettelse.
# Den installerer og afinstallerer OnlineRPG, så kør den ikke på en pc, hvor klienten er i brug.
$ErrorActionPreference = "Stop"
$PSNativeCommandUseErrorActionPreference = $true
Set-Location "$PSScriptRoot/.."
$port = 8099
$feed = "http://127.0.0.1:$port"
$exe = "$env:LOCALAPPDATA\Programs\onlinerpg\OnlineRPG.exe"

function Wait-Until([string]$what, [int]$seconds, [scriptblock]$test) {
  for ($i = 0; $i -lt $seconds; $i++) {
    if (& $test) { Write-Host "OK: $what"; return }
    Start-Sleep 1
  }
  throw "Det skete ikke inden for $seconds sekunder: $what"
}
function Version { if (Test-Path $exe) { (Get-Item $exe).VersionInfo.ProductVersion } }

if (Test-Path $exe) { throw "OnlineRPG er allerede installeret her." }
pnpm bundle
# Samme opsætning som den rigtige, men opdateringerne hentes fra denne maskine.
New-Item release -ItemType Directory -Force | Out-Null
$config = (Get-Content electron-builder.yml -Raw) -replace '(?ms)^publish:.*', "publish:`n  provider: generic`n  url: $feed`n"
Set-Content release/update-test.yml $config
foreach ($v in "0.0.1", "0.0.2") {
  pnpm exec electron-builder --win nsis --x64 --publish never "-c.extraMetadata.version=$v" "-c.directories.output=release/test-$v" --config release/update-test.yml
}
$server = Start-Process node -ArgumentList "scripts/feed.mjs", "release/test-0.0.2", $port -PassThru -NoNewWindow
try {
  Start-Process "release/test-0.0.1/OnlineRPG-Setup-0.0.1.exe" -ArgumentList "/S" -Wait
  Wait-Until "0.0.1 er installeret" 60 { (Version) -like "0.0.1*" }
  $app = Start-Process $exe -ArgumentList "--server=$feed" -PassThru
  Wait-Until "vinduet er åbent" 60 { $app.Refresh(); $app.MainWindowHandle -ne 0 }
  Wait-Until "den nye version er hentet" 120 { Test-Path "$env:LOCALAPPDATA\onlinerpg-updater\pending\update-info.json" }
  Start-Sleep 3
  [void]$app.CloseMainWindow()
  Wait-Until "programmet er lukket" 30 { $app.HasExited }
  Wait-Until "0.0.2 er installeret" 120 { (Version) -like "0.0.2*" }
  Start-Sleep 5
  Start-Process "$(Split-Path $exe)\Uninstall OnlineRPG.exe" -ArgumentList "/S" -Wait
  Wait-Until "programmet er afinstalleret" 60 { -not (Test-Path $exe) }
} finally {
  Stop-Process $server -ErrorAction SilentlyContinue
}
