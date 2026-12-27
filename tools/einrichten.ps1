# Fragt Zugangsdaten verdeckt ab, prüft sie und speichert sie per Windows-Verschlüsselung (DPAPI).
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$dir = Join-Path $env:USERPROFILE '.resell-radar'; $file = Join-Path $dir 'zugang.xml'
if (-not (Test-Path $dir)) { New-Item -ItemType Directory $dir | Out-Null }
icacls $dir /inheritance:r /grant:r "$($env:USERDOMAIN)\$($env:USERNAME):(OI)(CI)F" | Out-Null
$s = @{}; if (Test-Path $file) { $s = Import-Clixml -LiteralPath $file }
function Save-All { $s | Export-Clixml -LiteralPath $file -Force }
function Test-Part($what) { Push-Location $root; try { & node 'tools/pruefen.mjs' $what | Out-Host; return ($LASTEXITCODE -eq 0) } finally { Pop-Location } }
function Read-Clean($text) { $v = Read-Host $text -AsSecureString; $p = (New-Object Net.NetworkCredential('', $v)).Password -replace '\s', ''; if ($p) { ConvertTo-SecureString $p -AsPlainText -Force } }

Write-Host ''; Write-Host 'Resell Radar einrichten' -ForegroundColor Yellow
Write-Host 'Eingaben bleiben unsichtbar und werden verschluesselt auf diesem PC gespeichert.'
Write-Host 'Mit Enter ueberspringst du einen Punkt.'; Write-Host ''

Write-Host '1. Gmail' -ForegroundColor Yellow
$m = Read-Host 'Adresse des neuen Gmail-Kontos'
if ($m) {
  $s['MAIL_USER'] = ConvertTo-SecureString $m.Trim() -AsPlainText -Force
  for ($i = 0; $i -lt 3; $i++) {
    $p = Read-Clean 'App-Passwort (16 Buchstaben)'; if (-not $p) { break }
    $s['MAIL_PASS'] = $p; Save-All
    if (Test-Part 'mail') { break } else { $s.Remove('MAIL_PASS'); Save-All; Write-Host 'Bitte noch einmal versuchen.' }
  }
}
if ($s['MAIL_PASS']) {
  Write-Host ''; Write-Host '2. Deal-Nachrichten' -ForegroundColor Yellow
  $t = Read-Host 'An welche E-Mail-Adresse? (Enter = an das neue Gmail-Konto)'
  if ($t) { $s['MAIL_TO'] = ConvertTo-SecureString $t.Trim() -AsPlainText -Force } else { $s.Remove('MAIL_TO') }
  Save-All
  if (-not (Test-Part 'nachricht')) { Write-Host 'Die Testmail ging nicht raus. Claude kuemmert sich darum.' }
  Write-Host ''; Write-Host 'Gespeichert. Du kannst dieses Fenster schliessen.' -ForegroundColor Green
} else { Write-Host ''; Write-Host 'Nicht eingerichtet: Es fehlt ein gueltiges App-Passwort.' -ForegroundColor Red }
