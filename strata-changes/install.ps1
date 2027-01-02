# Puts the chat changes into the installed Strata 0.2.49. Quit Strata first. Run it from the unzipped restore pack.
param([string]$App = (Join-Path $env:LOCALAPPDATA 'Programs\Strata\host'))
$ErrorActionPreference = 'Stop'
$new = Join-Path $PSScriptRoot 'new'; $old = Join-Path $PSScriptRoot 'original'
if (-not (Test-Path -LiteralPath $new)) { throw 'The folder "new" is missing. Use the restore pack from the Releases page.' }
if ((Get-Content -LiteralPath "$App\package.json" -Raw | ConvertFrom-Json).version -ne '0.2.49') { throw 'This is only for Strata 0.2.49. Nothing was changed.' }
if (Get-Process strata-desktop -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $App.StartsWith((Split-Path $_.Path)) }) { throw 'Quit Strata first. Nothing was changed.' }
$hash = { param($f) (Get-FileHash -LiteralPath $f).Hash }
# Only replace files that are Strata's own, or ours from before.
foreach ($f in Get-ChildItem -LiteralPath $old -Recurse -File) {
  $name = $f.FullName.Substring($old.Length + 1); $now = & $hash "$App\$name"
  if ($now -ne (& $hash $f.FullName) -and $now -ne (& $hash "$new\$name")) { throw "$name was changed by something else. Nothing was changed." }
}
foreach ($f in Get-ChildItem -LiteralPath $new -Recurse -File) { Copy-Item -LiteralPath $f.FullName -Destination (Join-Path $App $f.FullName.Substring($new.Length + 1)) -Force }
'Done. Open Strata, then Serving, and turn on "Receive chats" and "Send them back".'
