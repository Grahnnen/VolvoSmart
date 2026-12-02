# Builds a VolvoSmart release for the Raspberry Pi (64-bit) on Windows.
#   powershell -ExecutionPolicy Bypass -File deploy\publish.ps1
# Output: out\volvosmart.tar.gz  ->  copy to the Pi and run install.sh (see docs\raspberry-pi.md).
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$out = Join-Path $root 'out'
$stage = Join-Path $out 'volvosmart'
if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
New-Item -ItemType Directory -Force $stage | Out-Null

Write-Host '1/4 Frontend (server mode)' -ForegroundColor Cyan
npm ci
if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' }
npm run build:pi
if ($LASTEXITCODE -ne 0) { throw 'frontend build failed' }

Write-Host '2/4 Backend tests' -ForegroundColor Cyan
dotnet test backend --nologo
if ($LASTEXITCODE -ne 0) { throw 'backend tests failed' }

Write-Host '3/4 Backend for linux-arm64 (self-contained, no .NET needed on the Pi)' -ForegroundColor Cyan
dotnet publish backend/VolvoSmart.Api -c Release -r linux-arm64 --self-contained true -o (Join-Path $stage 'app') --nologo
if ($LASTEXITCODE -ne 0) { throw 'dotnet publish failed' }
Remove-Item -Force (Join-Path $stage 'app/appsettings.Development.json') -ErrorAction SilentlyContinue
Copy-Item -Recurse dist (Join-Path $stage 'app/wwwroot')

Write-Host '4/4 Package' -ForegroundColor Cyan
# Copy the Pi-side scripts with Unix line endings, whatever git did on checkout.
foreach ($f in 'install.sh', 'volvosmart.service', 'volvosmart') {
  $text = [IO.File]::ReadAllText((Join-Path $root "deploy/$f")) -replace "`r`n", "`n"
  [IO.File]::WriteAllText((Join-Path $stage $f), $text, (New-Object Text.UTF8Encoding $false))
}
$tarball = Join-Path $out 'volvosmart.tar.gz'
if (Test-Path $tarball) { Remove-Item -Force $tarball }
tar -czf $tarball -C $out volvosmart
if ($LASTEXITCODE -ne 0) { throw 'tar failed' }

Write-Host ''
Write-Host "Done: $tarball" -ForegroundColor Green
Write-Host 'Copy it to the Pi:  scp out\volvosmart.tar.gz <user>@<pi-address>:~'
Write-Host 'Then on the Pi:     tar xzf volvosmart.tar.gz && sudo bash volvosmart/install.sh'
