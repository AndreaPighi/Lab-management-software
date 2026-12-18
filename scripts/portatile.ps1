# Prepara la versione portatile: un archivio .zip con il programma, la cartella "dati" e le istruzioni.
# Prima serve "npx tauri build". Risultato: src-tauri/target/release/bundle/portatile/*.zip
# Lo usa anche GitHub (.github/workflows/installer.yml).

$ErrorActionPreference = 'Stop'
$radice = Split-Path $PSScriptRoot -Parent
$rilascio = Join-Path $radice 'src-tauri/target/release'
$versione = (Get-Content (Join-Path $radice 'src-tauri/tauri.conf.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version

$uscita = Join-Path $rilascio 'bundle/portatile'
if (Test-Path $uscita) { Remove-Item $uscita -Recurse -Force }
$cartella = Join-Path $uscita 'Gestionale Christian portatile'
New-Item -ItemType Directory -Force (Join-Path $cartella 'dati') | Out-Null

# Dal nome il programma capisce di essere portatile (lib.rs, cartella_portatile).
Copy-Item (Join-Path $rilascio 'gestionale-christian.exe') (Join-Path $cartella 'Gestionale Christian portatile.exe')
Copy-Item (Join-Path $PSScriptRoot 'portatile-leggimi.txt') (Join-Path $cartella 'LEGGIMI.txt')
# Un file dentro "dati": senza, qualche programma che apre gli .zip salta la cartella vuota.
Copy-Item (Join-Path $PSScriptRoot 'portatile-leggimi-dati.txt') (Join-Path $cartella 'dati/LEGGIMI.txt')

$archivio = Join-Path $uscita "Gestionale-Christian_${versione}_portatile.zip"
Compress-Archive -Path $cartella -DestinationPath $archivio -CompressionLevel Optimal
Write-Output $archivio
