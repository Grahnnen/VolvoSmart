#requires -Version 7.3
param([Parameter(Mandatory)][ValidatePattern('^COM\d+$')][string]$Port)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
[Windows.Forms.Application]::EnableVisualStyles()
$f=[Windows.Forms.Form]::new()
$f.Text='VolvoSmart | MQTT | USB'
$f.ClientSize=[Drawing.Size]::new(510,468)
$f.StartPosition='CenterScreen'
$f.Font=[Drawing.Font]::new('Segoe UI',10)
$fields=@()
$i=0
foreach($label in @('Internetdelningens namn (2,4 GHz)','Wi-Fi-lösenord','MQTT-serverns värdnamn utan https:// och port','LilyGO:s eget MQTT-användarnamn','LilyGO:s MQTT-lösenord')) {
  $l=[Windows.Forms.Label]::new()
  $l.Text=$label
  $l.SetBounds(18,14+67*$i,470,25)
  $f.Controls.Add($l)
  $b=[Windows.Forms.TextBox]::new()
  $b.SetBounds(18,39+67*$i,470,30)
  $b.UseSystemPasswordChar=$i -in 1,4
  if ($i -eq 3) { $b.Text='car-v945-001' }
  $fields+=$b
  $f.Controls.Add($b)
  $i++
}
$note=[Windows.Forms.Label]::new()
$note.Text='Sparas i kortets flashminne. Använd ett separat enhetskonto. Lämna reläets skruvplint tom. Inga uppgifter sparas i repot.'
$note.SetBounds(18,350,476,62)
$f.Controls.Add($note)
$save=[Windows.Forms.Button]::new()
$save.Text='Verifiera TLS och spara på kortet'
$save.SetBounds(18,415,470,40)
$save.DialogResult='OK'
$f.Controls.Add($save)
$serial=[IO.Ports.SerialPort]::new($Port,115200)
$serial.Encoding=[Text.Encoding]::UTF8
$serial.ReadTimeout=500
$serial.WriteTimeout=3000
try {
 if ($f.ShowDialog() -ne 'OK'){return}
 $server=$fields[2].Text.Trim()
 if ([uri]::CheckHostName($server) -ne 'Dns' -or !$server.Contains('.')){throw 'Ange ett DNS-namn.'}
 if ($fields.Where({!$_.Text.Length}).Count -or $fields[1].Text.Length -lt 8) {throw 'Kontrollera alla fält och Wi-Fi-lösenordets längd.'}
 $tcp=[Net.Sockets.TcpClient]::new()
 try {
   if(!$tcp.ConnectAsync($server,8883).Wait(10000)){throw 'Ingen kontakt med MQTT-servern.'}
   $tls=[Net.Security.SslStream]::new($tcp.GetStream(),$false)
   if(!$tls.AuthenticateAsClientAsync($server).Wait(15000)){throw 'TLS tog för lång tid.'}
   $chain=[Security.Cryptography.X509Certificates.X509Chain]::new()
   $chain.ChainPolicy.RevocationMode='NoCheck'
   if(!$chain.Build([Security.Cryptography.X509Certificates.X509Certificate2]::new($tls.RemoteCertificate))){throw 'Kunde inte verifiera certifikatkedjan.'}
   $root=$chain.ChainElements[$chain.ChainElements.Count-1].Certificate.ExportCertificatePem()
 } finally {
   if($chain){$chain.Dispose()}
   if($tls){$tls.Dispose()}
   $tcp.Dispose()
 }
 $packet=@{ssid=$fields[0].Text;psk=$fields[1].Text;host=$server;user=$fields[3].Text;pass=$fields[4].Text;ca=$root} | ConvertTo-Json -Compress
 if([Text.Encoding]::UTF8.GetByteCount($packet) -gt 3900){throw 'Inställningarna är för stora för kortets minne.'}
 $serial.Open()
 $ready=$false
 for($i=0;$i -lt 12;$i++){
   $serial.WriteLine('hello')
   Start-Sleep -Milliseconds 400
   if($serial.ReadExisting() -match 'VOLVOSMART MQTT BENCH 1'){$ready=$true;break}
 }
 if(!$ready){throw 'Hittar inte rätt MQTT-testprogram på kortet.'}
 $serial.WriteLine($packet)
 Start-Sleep -Milliseconds 1400
 if($serial.ReadExisting() -notmatch 'SAVED'){throw 'Kortet bekräftade inte att uppgifterna sparats.'}
 Write-Host 'Sparat. Aktivera internetdelning och Maximera kompatibilitet på iPhone.'
 for($i=0;$i -lt 45;$i++){
   $serial.WriteLine('status')
   Start-Sleep -Milliseconds 1500
   $status=$serial.ReadExisting()
   if($status -match 'MQTT ONLINE'){Write-Host 'MQTT online.';return}
   if($status -match 'WIFI WAIT|CLOCK WAIT|MQTT WAIT|NOT CONFIGURED'){Write-Host $Matches[0]}
 }
 throw 'Kortet har ännu inte bekräftat anslutningen.'
} finally {
 $serial.Dispose()
 $f.Dispose()
 $packet=$null
}
