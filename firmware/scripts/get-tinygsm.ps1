# Copies LilyGO's TinyGSM fork (A7670 with MQTT over TLS) into firmware/lib/TinyGSM.
# Run once from the firmware folder:  powershell -ExecutionPolicy Bypass -File scripts\get-tinygsm.ps1
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$target = Join-Path $root "lib\TinyGSM"
$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("lilygo-modem-" + [guid]::NewGuid())

if (Test-Path $target) { Write-Host "lib\TinyGSM already exists, nothing to do."; exit 0 }

function Invoke-Git {
  git @args
  if ($LASTEXITCODE -ne 0) {
    if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp }
    throw "git $($args[0]) failed. Check the connection and run the script again."
  }
}

Invoke-Git clone --depth 1 --filter=blob:none --sparse https://github.com/Xinyuan-LilyGO/LilyGo-Modem-Series.git $tmp
Invoke-Git -C $tmp sparse-checkout set lib/TinyGSM
Invoke-Git -C $tmp log -1 --format="LilyGo-Modem-Series %h (%cs)"

New-Item -ItemType Directory -Force (Join-Path $root "lib") | Out-Null
Copy-Item -Recurse (Join-Path $tmp "lib\TinyGSM") $target
Remove-Item -Recurse -Force $tmp
Write-Host "Done: $target"
