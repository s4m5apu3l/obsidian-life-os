param(
  [string]$Version = "1.0.1",
  [string]$Source = (Resolve-Path ".").Path,
  [string]$Output = ""
)

if (-not $Output) { $Output = Join-Path $Source "dist" }
New-Item -ItemType Directory -Force -Path $Output | Out-Null

$staging = Join-Path $env:TEMP ("life-pack-" + [guid]::NewGuid().ToString("N"))
$inner = Join-Path $staging "obsidian-life-os"
New-Item -ItemType Directory -Force -Path $inner | Out-Null

$files = & git -C $Source -c core.quotepath=false ls-files
foreach ($file in $files) {
  $from = Join-Path $Source $file
  if (-not (Test-Path -LiteralPath $from)) { continue }
  $to = Join-Path $inner $file
  $dir = Split-Path -Parent $to
  if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
  Copy-Item -LiteralPath $from -Destination $to -Force
}

$zip = Join-Path $Output "obsidian-life-os-$Version.zip"
Remove-Item -LiteralPath $zip -Force -ErrorAction SilentlyContinue
Compress-Archive -Path $inner -DestinationPath $zip -CompressionLevel Optimal -Force
Remove-Item -LiteralPath $staging -Recurse -Force -ErrorAction SilentlyContinue
Write-Output $zip