/**
 * The one file a Windows PC needs: a .cmd that writes the relay's settings, builds the relay with the
 * compiler Windows already has, and starts it. The first lines are for cmd, the rest for PowerShell.
 * Everything in it can be read before it is run; it holds the key, so it erases itself at the end.
 */
export function installer(url: string, token: string, source: string): string {
  const text = `@echo off
title Nocturne
set "NCT_SELF=%~f0"
powershell -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "$t = [IO.File]::ReadAllText($env:NCT_SELF); Invoke-Expression $t.Substring($t.IndexOf('#'+'PS#') + 4)"
if errorlevel 1 (pause & exit /b 1)
pause
(goto) 2>nul & del "%~f0"
exit /b
#PS#
$ErrorActionPreference = 'Stop'
$settings = @'
${JSON.stringify({ url, token })}
'@
$source = @'
${source.replace(/^\uFEFF/, "").trimEnd()}
'@
$folder = Join-Path $env:APPDATA 'Nocturne'
$exe = Join-Path $folder 'NocturneLueurs.exe'
$cs = Join-Path $folder 'NocturneLueurs.cs'
$log = Join-Path $folder 'lueurs.log'
function Say($text, $color = 'Gray') { Write-Host "  $text" -ForegroundColor $color }
try {
  Write-Host ''
  Say 'Nocturne, les lumières du clavier' 'White'
  Write-Host ''
  Say '1/4  Réglages'
  New-Item -ItemType Directory -Force -Path $folder | Out-Null
  [IO.File]::WriteAllText((Join-Path $folder 'lueurs.json'), $settings)
  if (-not [Type]::GetTypeFromProgID('aura.sdk.1')) {
    Say "     Armoury Crate ne semble pas installé : sans lui, les couleurs ne changeront pas." 'Yellow'
  }

  Say '2/4  Construction du petit programme'
  if ((Test-Path $exe) -and (Get-Process NocturneLueurs -ErrorAction SilentlyContinue)) {
    Start-Process $exe '--stop' -Wait
    for ($i = 0; $i -lt 20 -and (Get-Process NocturneLueurs -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Milliseconds 500 }
    Get-Process NocturneLueurs -ErrorAction SilentlyContinue | Stop-Process -Force
  }
  $csc = 'Framework64', 'Framework' | ForEach-Object { Join-Path $env:WINDIR "Microsoft.NET\\$_\\v4.0.30319\\csc.exe" } | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $csc) { throw "Windows n'a pas son compilateur habituel (.NET Framework 4)." }
  [IO.File]::WriteAllText($cs, $source)
  $said = & $csc /nologo /codepage:65001 /optimize+ /target:winexe "/out:$exe" $cs
  if ($LASTEXITCODE -ne 0) { throw ("La construction a raté : " + ($said -join ' ')) }

  Say '3/4  Démarrage avec Windows'
  Start-Process $exe '--install' -Wait

  Say '4/4  Connexion à Nocturne'
  $before = if (Test-Path $log) { @(Get-Content $log -Encoding UTF8).Count } else { 0 }
  Start-Process $exe
  $news = @()
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 500
    if (Test-Path $log) { $news = @(Get-Content $log -Encoding UTF8 | Select-Object -Skip $before) }
    if ($news -match 'Connecté à|Hors ligne|Réglages') { break }
  }
  Write-Host ''
  if ($news -match 'Connecté à') {
    Say "C'est prêt. Le clavier garde ses couleurs, et change quand Nocturne a quelque chose à montrer." 'Green'
    Say 'Retourne sur la page Lumières et appuie sur « Essayer ».'
  } else {
    Say "Le programme est installé, mais il n'a pas encore joint Nocturne. Il réessaie tout seul." 'Yellow'
    if ($news) { Say ("Il dit : " + $news[-1]) }
  }
  Say 'Ce fichier contient ta clé : il va être effacé.'
  Write-Host ''
  exit 0
} catch {
  Write-Host ''
  Say "Ça n'a pas marché : $($_.Exception.Message)" 'Red'
  Say 'Rien d''autre n''a été changé sur ce PC. Tu peux relancer ce fichier.'
  Write-Host ''
  exit 1
}
`;
  return text.replace(/\r?\n/g, "\r\n");
}
