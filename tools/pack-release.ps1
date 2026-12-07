param(
  [string]$Version = "1.0.1",
  [string]$Source = (Resolve-Path ".").Path,
  [string]$Output = ""
)

$root = Split-Path -Parent $Source
if (-not $Output) { $Output = Join-Path $Source "dist" }
New-Item -ItemType Directory -Force -Path $Output | Out-Null

$staging = Join-Path $env:TEMP ("life-pack-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $staging | Out-Null
$inner = Join-Path $staging "obsidian-life-os"
Copy-Item -Path (Join-Path $Source "*") -Destination $inner -Recurse -Force
Copy-Item -Path (Join-Path $Source ".github") -Destination $inner -Recurse -Force -ErrorAction SilentlyContinue
Copy-Item -Path (Join-Path $Source ".gitignore") -Destination $inner -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $inner ".git") -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $inner "dist") -Recurse -Force -ErrorAction SilentlyContinue

$zip = Join-Path $Output "obsidian-life-os-$Version.zip"
Remove-Item $zip -Force -ErrorAction SilentlyContinue
Compress-Archive -Path $inner -DestinationPath $zip -CompressionLevel Optimal -Force
Remove-Item $staging -Recurse -Force -ErrorAction SilentlyContinue
Write-Output $zip