#requires -Version 7.3
param(
 [Parameter(Mandatory)][ValidatePattern('^[a-zA-Z0-9.-]+\.emqxsl\.com$')][string]$Broker,
 [Parameter(Mandatory)][ValidatePattern('^COM\d+$')][string]$Port,
 [Parameter(Mandatory)][ValidatePattern('^[a-zA-Z0-9_-]+$')][string]$UsbSerial
)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
$f=[Windows.Forms.Form]::new()
$f.Text='VolvoSmart | 4G'
$f.StartPosition='CenterScreen'
$f.ClientSize=[Drawing.Size]::new(545,226)
$f.Font=[Drawing.Font]::new('Segoe UI',11)
$f.TopMost=$true
$l=[Windows.Forms.Label]::new()
$l.SetBounds(18,16,510,60)
$l.Text="Ange EMQX-lösenordet för car-v945-001. Använd 12–96 tecken utan blanksteg, citattecken, omvänt snedstreck eller komma."
$p=[Windows.Forms.TextBox]::new()
$p.SetBounds(18,82,500,32)
$p.UseSystemPasswordChar=$true
$b=[Windows.Forms.Button]::new()
$b.SetBounds(18,124,500,40)
$b.Text='Verifiera i EMQX och spara på LilyGO via USB'
$m=[Windows.Forms.Label]::new()
$m.SetBounds(18,171,510,50)
$f.Controls.AddRange(@($l,$p,$b,$m))
$f.AcceptButton=$b
$b.Add_Click({
 if($p.Text -notmatch '^[!-~]{12,96}$' -or $p.Text -match '[",\\]'){$m.Text='Kontrollera tecknen och längden.';return}
 $b.Enabled=$false
 $m.Text='Kontrollerar anslutningen. Vänta upp till en minut.'
 $f.Refresh()
 try {
 $p.Text | & "$env:USERPROFILE/.platformio/penv/Scripts/python.exe" "$PSScriptRoot/pair-lte.py" $Broker $Port $UsbSerial
 $v=$LASTEXITCODE
 $m.Text=switch($v){0{'Sparat. LilyGO startar om. Stäng fönstret.'} 2{'EMQX nekade inloggningen. Kontrollera lösenordet för car-v945-001.'} 3{'Kontrollera USB, serienummer och port.'} 4{'Kunde inte nå EMQX säkert.'} 5{'Kortet är redan online.'} default{'Kontrollera anslutningen.'}}
 if($v -eq 0 -or $v -eq 5){$p.Clear();$p.Enabled=$false}else{$b.Enabled=$true}
 }catch{$m.Text='Anslutningsfel.';$b.Enabled=$true}
})
[void]$f.ShowDialog()
$f.Dispose()
