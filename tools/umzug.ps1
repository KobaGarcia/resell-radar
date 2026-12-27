# Umzug zu GitHub oder Schluesselwechsel (-Wechsel): erzeugt den Schluessel, verschluesselt die Daten, legt die Secrets einzeln in die Zwischenablage.
param([switch]$Wechsel)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent; $dir = Join-Path $env:USERPROFILE '.resell-radar'; $file = Join-Path $dir 'zugang.xml'
if (-not (Test-Path $file)) { Write-Host 'Bitte zuerst einrichten.cmd ausfuehren.' -ForegroundColor Red; exit 1 }
$s = Import-Clixml -LiteralPath $file
function Read-Plain($v) { (New-Object Net.NetworkCredential('', $v)).Password }
function New-Key {
  $abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'; $rng = [Security.Cryptography.RandomNumberGenerator]::Create(); $b = New-Object byte[] 1
  do { $k = ''; while ($k.Length -lt 32) { $rng.GetBytes($b); if ($b[0] -lt 220) { $k += $abc[$b[0] % 55] } } } until ($k -cmatch '[a-z]' -and $k -cmatch '[A-Z]' -and $k -match '\d')
  ConvertTo-SecureString $k -AsPlainText -Force
}
function Invoke-Vault { & node (Join-Path $root 'tools/tresor.mjs') @args | Out-Host; if ($LASTEXITCODE) { Write-Host 'Abgebrochen, es wurde nichts hochgeladen.' -ForegroundColor Red; exit 1 } }
function Copy-Secret($n) {
  Set-Clipboard (Read-Plain $s[$n]); Write-Host ''; Write-Host "Name: $n" -ForegroundColor Green
  Write-Host 'Der Wert liegt in der Zwischenablage. Bei GitHub mit Strg+V einfuegen und speichern.'; Read-Host 'Danach hier Enter druecken' | Out-Null
}
if ($Wechsel) {
  Write-Host 'Schluesselwechsel. Vorher bei GitHub unter Actions den Ablauf "Suche" deaktivieren und warten, bis kein Lauf mehr aktiv ist.' -ForegroundColor Yellow
  Write-Host 'Alte oeffentliche Kopien bleiben mit dem alten Schluessel lesbar. Ist er bekannt geworden, wechsle auch das Gmail-App-Passwort.'
  if ((Read-Host 'Zum Fortfahren JA eingeben') -cne 'JA') { exit 0 }
  Invoke-Vault sichern github
  $s['RADAR_KEY_ALT'] = $s['RADAR_KEY']; $s['RADAR_KEY'] = New-Key; $s | Export-Clixml -LiteralPath $file -Force
  Invoke-Vault packen alt; Copy-Secret 'RADAR_KEY'; Invoke-Vault hochladen
  Write-Host 'Jetzt den Ablauf "Suche" wieder aktivieren.' -ForegroundColor Yellow
} else {
  if (-not $s['RADAR_KEY']) { $s['RADAR_KEY'] = New-Key; $s | Export-Clixml -LiteralPath $file -Force }
  Invoke-Vault packen lokal
  if ($env:RADAR_UMZUG_TEST) { exit 0 }
  Write-Host ''; Write-Host 'Jetzt die Secrets bei GitHub anlegen.' -ForegroundColor Yellow
  Write-Host 'Settings > Secrets and variables > Actions > New repository secret'
  foreach ($n in 'RADAR_KEY', 'MAIL_USER', 'MAIL_PASS', 'MAIL_TO') { if ($s[$n]) { Copy-Secret $n } }
}
Set-Clipboard (Read-Plain $s['RADAR_KEY']); Write-Host ''
Write-Host 'RADAR_KEY ist auch dein Passwort fuer das Dashboard auf dem iPhone. Es liegt noch einmal in der Zwischenablage.' -ForegroundColor Yellow
Write-Host 'Speichere es jetzt in deinem Passwortmanager. Ohne dieses Passwort sind die Daten verloren.'
Read-Host 'Danach Enter druecken, die Zwischenablage wird geleert' | Out-Null; Set-Clipboard ' '
