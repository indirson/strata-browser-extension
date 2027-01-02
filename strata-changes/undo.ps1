# Puts Strata 0.2.49 back as it was. Quit Strata first. Run it from the unzipped restore pack.
param([string]$App = (Join-Path $env:LOCALAPPDATA 'Programs\Strata\host'))
$ErrorActionPreference = 'Stop'
$new = Join-Path $PSScriptRoot 'new'; $old = Join-Path $PSScriptRoot 'original'
if (-not (Test-Path -LiteralPath $old)) { throw 'The folder "original" is missing. Use the restore pack from the Releases page.' }
if ((Get-Content -LiteralPath "$App\package.json" -Raw | ConvertFrom-Json).version -ne '0.2.49') { throw 'Strata was updated since, so there is nothing to undo.' }
if (Get-Process strata-desktop -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $App.StartsWith((Split-Path $_.Path)) }) { throw 'Quit Strata first. Nothing was changed.' }
foreach ($f in Get-ChildItem -LiteralPath $new -Recurse -File) {
  $name = $f.FullName.Substring($new.Length + 1); $target = Join-Path $App $name
  if (Test-Path -LiteralPath "$old\$name") { Copy-Item -LiteralPath "$old\$name" -Destination $target -Force }
  elseif (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target }
}
'Done. Open Strata again.'
