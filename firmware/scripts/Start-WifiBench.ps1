#requires -Version 7.3
# Windows. Run in a separate pwsh process so pairing credentials die with it.
param([string]$Port = 'COM7', [switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot\..\..").Path
$work = Join-Path $root 'out\wifi-bench'
$dll = Join-Path $root 'backend\VolvoSmart.Api\bin\Debug\net10.0\VolvoSmart.Api.dll'
$web = Join-Path $work 'web'
$env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'
$env:VolvoSmart__DataDirectory = Join-Path $work 'data'
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.Application]::EnableVisualStyles()
# A previous session can still be polling after USB was unplugged. Only offer to
# stop this checkout's bench process. Never take over another service's port.
$listener = Get-NetTCPConnection -LocalPort 5087 -State Listen -LocalAddress 127.0.0.1 -ErrorAction SilentlyContinue
if ($listener) {
    $ownerId = $listener.OwningProcess
    $process = Get-Process -Id $ownerId
    $owner = Get-CimInstance Win32_Process -Filter "ProcessId=$ownerId"
    if ($owner.Name -ne 'dotnet.exe' -or !$owner.CommandLine.Contains($dll) -or
        !$owner.CommandLine.Contains($web) -or !$owner.CommandLine.Contains('http://127.0.0.1:5087')) {
        throw 'En annan tjänst använder port 5087.'
    }
    $choice = [Windows.Forms.MessageBox]::Show(
        'Starta om den lokala bänkservern och anslut kortet igen? Efter omstart av kortet behövs Wi-Fi-lösenordet igen.',
        'VolvoSmart', 'YesNo', 'Question')
    if ($choice -ne 'Yes') { return }
    if (!$process.HasExited) { Stop-Process -InputObject $process; $process.WaitForExit() }
}
if (!$SkipBuild) {
    Push-Location $root
    try {
        dotnet build backend/VolvoSmart.Api
        if ($LASTEXITCODE) { throw 'Backend build failed' }
        $env:VITE_WIFI_BENCH = '1'
        npm.cmd run build:pi -- --outDir out/wifi-bench/web
        if ($LASTEXITCODE) { throw 'App build failed' }
    } finally { Pop-Location }
}
if (!(Test-Path $dll) -or !(Test-Path "$web\index.html")) { throw 'Build the app first.' }

function New-BenchField($form, $y, $title, $masked) {
    $label = [Windows.Forms.Label]::new()
    $label.SetBounds(24, $y, 414, 24)
    $label.Text = $title
    $form.Controls.Add($label)
    $field = [Windows.Forms.TextBox]::new()
    $field.SetBounds(24, ($y+25), 410, 28)
    $field.UseSystemPasswordChar = $masked
    $form.Controls.Add($field)
    return $field
}
function Connect-BenchBoard([string]$ssid, [string]$password) {
    $serial = [IO.Ports.SerialPort]::new($Port,115200)
    $serial.Encoding = [Text.Encoding]::UTF8
    $serial.ReadTimeout = 500
    $serial.WriteTimeout = 3000
    $key = [Security.Cryptography.ECDsa]::Create([Security.Cryptography.ECCurve+NamedCurves]::nistP256)
    $request = [Security.Cryptography.X509Certificates.CertificateRequest]::new(
        'CN=VolvoSmart bench', $key, [Security.Cryptography.HashAlgorithmName]::SHA256)
    $cert = $request.CreateSelfSigned([DateTimeOffset]::UtcNow.AddDays(-1), [DateTimeOffset]::UtcNow.AddDays(7))
    try {
        $serial.Open()
        $ready = $false
        for ($i=0; $i -lt 8; $i++) {
            $serial.WriteLine('hello')
            Start-Sleep -Milliseconds 400
            if ($serial.ReadExisting() -match 'VOLVOSMART WIFI BENCH 1') { $ready=$true; break }
        }
        if (!$ready) {throw "Hittar inte VolvoSmart Wi-Fi på $Port. Kontrollera kabel och program."}
        $token = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
        $packet = @{
            ssid=$ssid; password=$password; token=$token
            cert=$cert.ExportCertificatePem(); key=$key.ExportECPrivateKeyPem()
        } | ConvertTo-Json -Compress
        $serial.WriteLine($packet)
        $deadline = [DateTime]::UtcNow.AddSeconds(38)
        while ([DateTime]::UtcNow -lt $deadline) {
            try { $line = $serial.ReadLine().Trim() } catch [TimeoutException] {continue}
            if ($line -match '^ONLINE ([0-9.]+)$') {
                $env:VolvoSmart__Vehicle__WifiBench__Address = $Matches[1]
                $env:VolvoSmart__Vehicle__WifiBench__Token = $token
                $env:VolvoSmart__Vehicle__WifiBench__CertificateSha256 = $cert.GetCertHashString('SHA256')
                return
            }
            if ($line -eq 'WIFI_ERROR') { throw 'Nätet svarade inte inom 30 sekunder. Kontrollera stavning, stora och små bokstäver samt lösenord.' }
            if ($line -in 'INVALID','BUSY','TLS_ERROR') {throw "Kortet svarade $line. Tryck på RST och försök igen."}
        }
        throw 'Ingen bekräftelse från kortet. Tryck på RST och försök igen.'
    } finally {
        $serial.Dispose()
        $cert.Dispose()
        $key.Dispose()
    }
}

$first = !(Test-Path "$work\data\users.json")
$form = [Windows.Forms.Form]::new()
$form.Text = "VolvoSmart  ·  LilyGO  ·  $Port"
$form.Font = [Drawing.Font]::new('Segoe UI', 10)
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
$form.ClientSize = [Drawing.Size]::new(460, $(if ($first) {350} else {278}))
$network = New-BenchField $form 20 'Wi-Fi på samma nät som datorn (2,4 GHz)' $false
$wifi = New-BenchField $form 90 'Wi-Fi-lösenord, skickas bara till kortet via USB' $true
if ($first) { $app = New-BenchField $form 160 'Välj separat lösenord för kontot bench (minst 12 tecken)' $true }
$label = [Windows.Forms.Label]::new()
$label.SetBounds(24, ($form.ClientSize.Height-112), 414, 47)
$label.Text = 'Endast USB-ström. Låt bil och last vara bortkopplade. Wi-Fi-uppgifterna försvinner när kortet startas om.'
$form.Controls.Add($label)
$button = [Windows.Forms.Button]::new()
$button.SetBounds(24, ($form.ClientSize.Height-61), 410, 38)
$button.Text = 'Anslut LilyGO och starta VolvoSmart'
$button.DialogResult = 'OK'
$form.Controls.Add($button)
$form.AcceptButton = $button
Write-Host 'Waiting for local Wi-Fi input.'
try {
    while ($true) {
        if ($form.ShowDialog() -ne 'OK') {Write-Host 'Cancelled.'; return}
        try {
            $n = [Text.Encoding]::UTF8.GetByteCount($network.Text)
            $p = [Text.Encoding]::UTF8.GetByteCount($wifi.Text)
            if ($n -lt 1 -or $n -gt 32 -or $p -lt 8 -or $p -gt 63) {throw 'Kontrollera nätverksnamn (1–32 byte) och lösenord (8–63 byte).'}
            if ($first -and ($app.Text.Length -lt 12 -or $app.Text -ceq $wifi.Text)) {throw 'Välj ett separat applösenord med minst 12 tecken.'}
            Write-Host 'Pairing over USB...'
            Connect-BenchBoard $network.Text $wifi.Text
            $wifi.Clear()
            if ($first) {
                $app.Text | dotnet $dll user add bench
                $app.Clear()
                if ($LASTEXITCODE) {throw 'Kunde inte skapa det lokala kontot.'}
            }
            break
        } catch {
            Write-Host 'Pairing failed. Check the local dialog.'
            $label.Text = $_.Exception.Message
        }
    }
} finally { $form.Dispose() }
$env:VolvoSmart__Vehicle__Link = 'WifiBench'
$env:VolvoSmart__Auth__SecureCookie = 'false'
$env:VolvoSmart__Vehicle__OfflineAfterSeconds = '10'
$env:ASPNETCORE_ENVIRONMENT = 'Production'
Set-Location (Split-Path $dll)
Write-Host 'Paired. Sign in as bench at http://127.0.0.1:5087'
dotnet $dll --urls 'http://127.0.0.1:5087' --webroot $web
