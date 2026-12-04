param(
  [ValidateSet("backup", "restore")]
  [string]$Action = "backup",
  [string]$Label = "",
  [switch]$Quiet
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$root = [System.IO.Path]::GetFullPath($PSScriptRoot)
$backupDir = Join-Path $root "backups"
if (-not (Test-Path -LiteralPath $backupDir)) {
  New-Item -ItemType Directory -Path $backupDir | Out-Null
}

function New-CleanSlug([string]$text) {
  if ([string]::IsNullOrWhiteSpace($text)) { return "" }
  $slug = ($text.Trim() -replace '[^a-zA-Z0-9_-]+', '-').Trim('-')
  if ($slug.Length -gt 32) { $slug = $slug.Substring(0, 32).Trim('-') }
  return $slug
}

function Save-AppZip([string]$prefix, [string]$noteSlug = "") {
  $stamp = Get-Date -Format "yyyy-MM-dd_HH-mm-ss"
  $suffix = if ($noteSlug) { "_$noteSlug" } else { "" }
  $zipName = "$prefix-$stamp$suffix.zip"
  $zipPath = Join-Path $backupDir $zipName

  $files = Get-ChildItem -LiteralPath $root -Recurse -File | Where-Object {
    $rel = $_.FullName.Substring($root.Length).TrimStart('\', '/')
    $top = ($rel -split '[\\/]')[0].ToLowerInvariant()
    $top -ne "backups" -and $top -ne ".git"
  }

  if (Test-Path -LiteralPath $zipPath) {
    Remove-Item -LiteralPath $zipPath -Force
  }

  $zip = [System.IO.Compression.ZipFile]::Open($zipPath, [System.IO.Compression.ZipArchiveMode]::Create)
  try {
    foreach ($f in $files) {
      $rel = $f.FullName.Substring($root.Length).TrimStart('\', '/').Replace('\', '/')
      [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
        $zip,
        $f.FullName,
        $rel,
        [System.IO.Compression.CompressionLevel]::Optimal
      ) | Out-Null
    }
  } finally {
    $zip.Dispose()
  }

  return @{ Path = $zipPath; Name = $zipName; Count = $files.Count }
}

if ($Action -eq "backup") {
  Write-Host ""
  Write-Host "  Cadence — Save App Files Backup" -ForegroundColor Cyan
  Write-Host "  -------------------------------"
  Write-Host ""

  if (-not $Quiet -and [string]::IsNullOrWhiteSpace($Label)) {
    Write-Host "  Optional short note (e.g. 'before changing colors'), or just press Enter:"
    $Label = Read-Host "  Note"
  }

  $slug = New-CleanSlug $Label
  $res = Save-AppZip -prefix "cadence-files" -noteSlug $slug
  $sizeKb = [Math]::Max(1, [Math]::Round((Get-Item -LiteralPath $res.Path).Length / 1024))

  Write-Host ""
  Write-Host "  Backup saved!" -ForegroundColor Green
  Write-Host "  File:   backups\$($res.Name) ($sizeKb KB, $($res.Count) files)"
  Write-Host ""
  Write-Host "  Tip: Your logged weigh-ins & workouts live in your browser." -ForegroundColor DarkGray
  Write-Host "  To back those up too, use Goals -> Safety & backups -> Save backup file." -ForegroundColor DarkGray
  Write-Host ""
  exit 0
}

# Restore flow
Write-Host ""
Write-Host "  Cadence — Restore App Files From Backup" -ForegroundColor Cyan
Write-Host "  ---------------------------------------"
Write-Host ""

$zips = @(Get-ChildItem -LiteralPath $backupDir -Filter "*.zip" -File | Sort-Object LastWriteTime -Descending)
if ($zips.Count -eq 0) {
  Write-Host "  No backup files found in the 'backups' folder yet." -ForegroundColor Yellow
  Write-Host "  Double-click backup-app.bat first to create a backup snapshot."
  Write-Host ""
  exit 1
}

for ($i = 0; $i -lt $zips.Count; $i++) {
  $z = $zips[$i]
  $num = $i + 1
  $when = $z.LastWriteTime.ToString("MMM d, yyyy h:mm tt")
  $kb = [Math]::Max(1, [Math]::Round($z.Length / 1024))
  Write-Host ("  [{0}] {1}   ({2} - {3} KB)" -f $num, $z.Name, $when, $kb)
}

Write-Host ""
$choiceRaw = Read-Host "  Enter the number to restore (or press Enter to cancel)"
if ([string]::IsNullOrWhiteSpace($choiceRaw)) {
  Write-Host "  Cancelled. Nothing was changed." -ForegroundColor DarkGray
  Write-Host ""
  exit 0
}

$choiceNum = 0
if (-not [int]::TryParse($choiceRaw.Trim(), [ref]$choiceNum) -or $choiceNum -lt 1 -or $choiceNum -gt $zips.Count) {
  Write-Host "  Invalid selection. Nothing was changed." -ForegroundColor Yellow
  Write-Host ""
  exit 1
}

$chosen = $zips[$choiceNum - 1]
Write-Host ""
Write-Host "  You chose: $($chosen.Name)" -ForegroundColor White
Write-Host "  (A safety copy of your current files will be saved first just in case.)" -ForegroundColor DarkGray
$confirm = Read-Host "  Type Y to restore, or anything else to cancel"
if ($confirm.Trim().ToUpperInvariant() -ne "Y") {
  Write-Host "  Cancelled. Nothing was changed." -ForegroundColor DarkGray
  Write-Host ""
  exit 0
}

$safety = Save-AppZip -prefix "before-restore"
Write-Host "  Saved safety snapshot: backups\$($safety.Name)" -ForegroundColor DarkGray

$archive = [System.IO.Compression.ZipFile]::OpenRead($chosen.FullName)
try {
  foreach ($entry in $archive.Entries) {
    if ([string]::IsNullOrEmpty($entry.Name)) { continue }
    $entryRel = $entry.FullName.Replace('/', '\').TrimStart('\')
    $destPath = [System.IO.Path]::GetFullPath((Join-Path $root $entryRel))
    if (-not $destPath.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) { continue }
    $destDir = [System.IO.Path]::GetDirectoryName($destPath)
    if (-not (Test-Path -LiteralPath $destDir)) {
      New-Item -ItemType Directory -Path $destDir | Out-Null
    }
    [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $destPath, $true)
  }
} finally {
  $archive.Dispose()
}

Write-Host ""
Write-Host "  Restored successfully from $($chosen.Name)!" -ForegroundColor Green
Write-Host "  Refresh your browser (Ctrl+Shift+R) to see the restored version."
Write-Host "  (Your logged weigh-ins & workouts in the browser were NOT touched.)" -ForegroundColor DarkGray
Write-Host ""
exit 0
