# Builds Joudify, signs the update, and publishes it as a GitHub release.
# Installed copies of Joudify find the new version through latest.json (update-main.js).
#
#   1. Bump "version" in package.json.
#   2. Write what changed in release-notes.md (Arabic is fine, keep it UTF-8).
#   3. Build the phone APK first if it changed (npm run apk): the installer carries it.
#   4. Run:  npm run release
#
# Needs the signing key at %USERPROFILE%\.joudify\update.key. Without that exact key,
# installed copies refuse the update. Keep a backup of it somewhere safe.
# (This file is ASCII on purpose: Windows PowerShell 5.1 misreads UTF-8 scripts.)

param(
    [string]$Repo = "Yussif20/joudify",
    [string]$NotesFile = "release-notes.md"
)

# "Continue": PowerShell 5.1 turns anything gh or npm prints on stderr into a fatal error
# under "Stop". Native commands are checked with $LASTEXITCODE instead.
$ErrorActionPreference = "Continue"
$root = Split-Path $PSScriptRoot -Parent
Set-Location $root -ErrorAction Stop

$keyPath = Join-Path $env:USERPROFILE ".joudify\update.key"
if (-not (Test-Path $keyPath)) { throw "Signing key not found: $keyPath" }

$version = ([IO.File]::ReadAllText((Join-Path $root "package.json")) | ConvertFrom-Json).version
$tag = "v$version"
Write-Host "Releasing Joudify $version to $Repo"

gh repo view $Repo --json name | Out-Null
if ($LASTEXITCODE -ne 0) { throw "GitHub repo $Repo not found (or gh is not logged in)" }
gh release view $tag --repo $Repo 2>$null | Out-Null
if ($LASTEXITCODE -eq 0) { throw "Release $tag already exists: bump the version first" }
if (-not (Test-Path (Join-Path $root "remote\joudify-remote.apk"))) { Write-Warning "remote\joudify-remote.apk is missing: the installer will not carry the phone app (npm run apk)" }

$notesPath = Join-Path $root $NotesFile
$notes = if (Test-Path $notesPath) { $notesPath } else { "-" }

npm run dist
if ($LASTEXITCODE -ne 0) { throw "Build failed" }

$dist = Join-Path $root "dist"
$built = Join-Path $dist "Joudify Setup.exe"
if (-not (Test-Path $built)) { throw "No installer at $built" }

# GitHub turns spaces in asset names into dots, so the uploaded names have none.
$out = Join-Path $dist "release"
if (Test-Path $out) { Remove-Item $out -Recurse -Force -ErrorAction Stop }
New-Item -ItemType Directory $out -ErrorAction Stop | Out-Null
$setupName = "Joudify-Setup-$version.exe"
$setup = Join-Path $out $setupName
Copy-Item $built $setup -ErrorAction Stop
# The same installer under a name that never changes, so one link always gives the newest:
# https://github.com/<repo>/releases/latest/download/Joudify-Setup.exe
$shareable = Join-Path $out "Joudify-Setup.exe"
Copy-Item $built $shareable -ErrorAction Stop

$latest = Join-Path $out "latest.json"
node build/update-sign.js manifest $setup $version $notes $latest
if ($LASTEXITCODE -ne 0) { throw "Signing failed" }

$ghArgs = @("release", "create", $tag, $setup, $shareable, $latest, "--repo", $Repo, "--title", "Joudify $version")
if ($notes -ne "-") { $ghArgs += @("--notes-file", $notesPath) } else { $ghArgs += @("--notes", "") }
gh @ghArgs
if ($LASTEXITCODE -ne 0) { throw "gh release create failed" }

Write-Host "Done: https://github.com/$Repo/releases/tag/$tag"
