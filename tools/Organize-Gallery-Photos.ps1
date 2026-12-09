<#
  Organize-Gallery-Photos.ps1
  Makes a clean copy of a photo project folder, ready to upload to Google Drive
  for the website's Photo Gallery (see GALLERY.md). The original folder is only
  READ: nothing in it is moved, renamed or deleted.

  What it does
    - Each numbered sub-folder (01_Induction_Ceremony_2023 ...) becomes a collection,
      renamed for the website: "01 - Induction Ceremony 2023".
    - Copies only photos (jpg, jpeg, png, heic, webp, tif). Design files, zips,
      text and scripts are left out. Photos in deeper sub-folders are included.
    - Skips folders that are not for the gallery: names starting with _ or 99,
      and names with PREVIEW, backup, duplicate, "not used" or cover in them.
    - "XX_Name_REPAIRED" is merged into "XX_Name": a repaired photo replaces the
      original of the same name, so each photo appears once, in its best version.
    - Safe to run again: photos already copied are skipped.

  How to run (Windows)
    1. Save this file, e.g. in C:\PATHFINDER MAGAZINE_FINAL
    2. Right-click it > "Run with PowerShell"
       or, in PowerShell:
         powershell -ExecutionPolicy Bypass -File "C:\PATHFINDER MAGAZINE_FINAL\Organize-Gallery-Photos.ps1"
    Options:
      -Source "D:\Some folder"        folder to read   (default: C:\PATHFINDER MAGAZINE_FINAL)
      -Destination "D:\Gallery copy"  folder to create (default: next to the source, "<name> - GALLERY")
      -Preview                        only show what would be copied
      -Include "00_Cover"             also take a folder that would be skipped
#>
param(
    [string]$Source = "C:\PATHFINDER MAGAZINE_FINAL",
    [string]$Destination = "",
    [switch]$Preview,
    [string[]]$Include = @()
)

$ErrorActionPreference = "Stop"
$PhotoTypes = @(".jpg", ".jpeg", ".png", ".heic", ".heif", ".webp", ".tif", ".tiff")
$SkipPattern = "PREVIEW|backup|duplicate|not[ _-]*used|cover"

if (-not (Test-Path -LiteralPath $Source -PathType Container)) {
    Write-Host "Folder not found: $Source" -ForegroundColor Red
    Write-Host 'Run again with -Source "the folder with your photo folders".'
    exit 1
}
$Source = (Resolve-Path -LiteralPath $Source).Path.TrimEnd('\', '/')
if (-not $Destination) {
    $Destination = Join-Path (Split-Path $Source -Parent) ((Split-Path $Source -Leaf) + " - GALLERY")
}

# "01_Induction_Ceremony_2023" -> "01 - Induction Ceremony 2023"
function Get-CollectionName([string]$folder) {
    $name = $folder -replace "[ _-]+REPAIRED$", ""
    $m = [regex]::Match($name, "^(\d+)[ _.\-]+(.+)$")
    if ($m.Success) { $name = $m.Groups[1].Value + " - " + $m.Groups[2].Value }
    $name = ($name -replace "_", " ") -replace "\s{2,}", " "
    return $name.Trim()
}

# Same photo, original or repaired: "IMG_12_repaired.JPG" and "img_12.jpg" -> "img_12"
function Get-PhotoKey([string]$fileName) {
    $base = [IO.Path]::GetFileNameWithoutExtension($fileName).ToLower()
    return ($base -replace "[ _-]*(repaired|fixed|edited)$", "")
}

function Get-Photos([string]$folder) {
    Get-ChildItem -LiteralPath $folder -Recurse -File | Where-Object {
        ($PhotoTypes -contains $_.Extension.ToLower()) -and
        # leave out anything inside a sub-folder whose name starts with _
        (-not ($_.DirectoryName.Substring($folder.Length) -match "[\\/]_"))
    }
}

# ---------- decide which folders become collections ----------
$groups = [ordered]@{}
$skipped = @()
foreach ($dir in (Get-ChildItem -LiteralPath $Source -Directory | Sort-Object Name)) {
    $forced = $Include -contains $dir.Name
    if (-not $forced -and ($dir.Name -match "^[_.]" -or $dir.Name -match "^99" -or $dir.Name -match $SkipPattern)) {
        $skipped += $dir.Name
        continue
    }
    $collection = Get-CollectionName $dir.Name
    if (-not $groups.Contains($collection)) { $groups[$collection] = @{ Original = $null; Repaired = $null } }
    if ($dir.Name -match "[ _-]+REPAIRED$") { $groups[$collection].Repaired = $dir.FullName }
    else { $groups[$collection].Original = $dir.FullName }
}

Write-Host ""
Write-Host "Reading:  $Source"
Write-Host "Creating: $Destination"
if ($Preview) { Write-Host "(preview only: nothing is copied)" -ForegroundColor Yellow }
Write-Host ""

$totalPhotos = 0; $totalBytes = 0; $copied = 0
foreach ($collection in $groups.Keys) {
    $g = $groups[$collection]
    # photo key -> file; repaired versions are added last so they win
    $chosen = [ordered]@{}
    $fromRepaired = 0
    foreach ($part in @($g.Original, $g.Repaired)) {
        if (-not $part) { continue }
        foreach ($f in (Get-Photos $part | Sort-Object { $_.FullName.Split([char[]]'\/').Count }, FullName)) {   # top-level photos first
            # same sub-folder + same name = same photo (so a repaired copy replaces its original)
            $key = $f.DirectoryName.Substring($part.Length).ToLower().Replace('\', '/') + "/" + (Get-PhotoKey $f.Name)
            if ($part -eq $g.Repaired) { $fromRepaired++ }
            $chosen[$key] = $f
        }
    }
    if ($chosen.Count -eq 0) {
        $skipped += "$collection (no photos)"
        continue
    }

    $target = Join-Path $Destination $collection
    $used = @{}
    $bytes = 0
    foreach ($f in $chosen.Values) {
        # two photos with the same file name in different sub-folders: add the sub-folder name
        $name = $f.Name
        if ($used.ContainsKey($name.ToLower())) { $name = $f.Directory.Name + "_" + $f.Name }
        $used[$name.ToLower()] = $true
        $bytes += $f.Length
        if (-not $Preview) {
            if (-not (Test-Path -LiteralPath $target)) { New-Item -ItemType Directory -Path $target | Out-Null }
            $dest = Join-Path $target $name
            $existing = Get-Item -LiteralPath $dest -ErrorAction SilentlyContinue
            if (-not $existing -or $existing.Length -ne $f.Length) {
                Copy-Item -LiteralPath $f.FullName -Destination $dest -Force
                $copied++
            }
        }
    }
    $note = ""
    if ($g.Repaired) { $note = "  (repaired versions used: $fromRepaired)" }
    Write-Host ("  {0,-40} {1,5} photos  {2,8:N0} MB{3}" -f $collection, $chosen.Count, ($bytes / 1MB), $note) -ForegroundColor Green
    $totalPhotos += $chosen.Count
    $totalBytes += $bytes
}

Write-Host ""
Write-Host ("  {0,-40} {1,5} photos  {2,8:N0} MB" -f "TOTAL", $totalPhotos, ($totalBytes / 1MB))
if ($skipped.Count) {
    Write-Host ""
    Write-Host "Left out (not for the gallery):" -ForegroundColor DarkGray
    $skipped | ForEach-Object { Write-Host "  - $_" -ForegroundColor DarkGray }
    Write-Host '  To include one anyway, run again with -Include "folder name".' -ForegroundColor DarkGray
}
Write-Host ""
if ($Preview) {
    Write-Host "Preview finished. Run again without -Preview to make the copy."
} else {
    Write-Host "Done: $copied photo(s) copied into:" -ForegroundColor Green
    Write-Host "  $Destination"
    Write-Host ""
    Write-Host "Next: upload that folder to Google Drive (drag it into drive.google.com),"
    Write-Host "share it as 'Anyone with the link', and add one row to the Galleries tab."
}
if ($Host.Name -eq "ConsoleHost" -and -not $env:NO_PAUSE) {
    Write-Host ""
    Read-Host "Press Enter to close"
}
