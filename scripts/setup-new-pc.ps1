# Copyright (c) 2026 Eric Thai - Thai Ba Hoa. All rights reserved. See LICENSE.txt.
# Lumen Notes - set up building on another PC, in one command.
# Run it straight from the synced vault (no need to copy anything first):
#
#   powershell -ExecutionPolicy Bypass -File "<vault>\03-Du-An\build app cho cong ty\Lumen Notes\source\scripts\setup-new-pc.ps1"
#
# What it does:
#   1. checks Git and Node.js (with -InstallTools, installs them with winget)
#   2. clones the source from the vault to a folder on this PC (default C:\dev\Lumen-Notes),
#      or pulls the latest changes if that folder already exists
#   3. installs the libraries (npm; needs internet the first time)
#   4. builds the app into dist-<version>  (skip with -NoBuild)
#   5. runs the quick self-test of the AI connection  (skip with -NoTest)
#
# Options:
#   -Target D:\Lumen-Notes        where to put the working copy
#   -Proxy http://host:port       company proxy for npm / downloads
#   -InstallTools                 install missing Git / Node.js with winget
#   -NoBuild  -NoTest             skip those steps
#
# Never build inside the vault: node_modules (~650 MB) and the builds (GBs) would be synced by OneDrive.
param(
  [string]$Target = 'C:\dev\Lumen-Notes',
  [string]$Proxy = '',
  [switch]$InstallTools,
  [switch]$NoBuild,
  [switch]$NoTest
)
$ErrorActionPreference = 'Stop'
$Source = Split-Path -Parent $PSScriptRoot   # the "source" folder in the vault (this script lives in source\scripts)

function Step($text) { Write-Host ''; Write-Host "==> $text" -ForegroundColor Cyan }
function Fail($text) { Write-Host ''; Write-Host "STOPPED: $text" -ForegroundColor Red; exit 1 }
function Have($cmd) { return [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }
function Run($exe, [string[]]$argList) {
  & $exe @argList
  if ($LASTEXITCODE -ne 0) { Fail "$exe $($argList -join ' ') failed (exit code $LASTEXITCODE)" }
}
function RefreshPath { $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User') }

Write-Host 'Lumen Notes - setup on this PC' -ForegroundColor Yellow
Write-Host "Source (vault): $Source"
Write-Host "Working copy  : $Target"

if ($Target.TrimEnd('\').ToLower().StartsWith($Source.TrimEnd('\').ToLower()) -or $Target -match 'OneDrive') {
  Fail 'The working copy must be outside OneDrive (for example C:\dev\Lumen-Notes). Use -Target.'
}
if (-not (Test-Path (Join-Path $Source '.git'))) { Fail "No git repository at $Source. Run this script from the vault's Lumen Notes\source\scripts folder, and wait until OneDrive has finished syncing it." }

if ($Proxy) {
  $env:HTTP_PROXY = $Proxy; $env:HTTPS_PROXY = $Proxy
  $env:npm_config_proxy = $Proxy; $env:npm_config_https_proxy = $Proxy
  $env:ELECTRON_GET_USE_PROXY = '1'; $env:GLOBAL_AGENT_HTTPS_PROXY = $Proxy
  Write-Host "Proxy         : $Proxy"
}

# ---------- 1. tools ----------
Step '1/5  Checking Git and Node.js'
$missing = @()
if (-not (Have 'git')) { $missing += 'Git.Git' }
if (-not (Have 'node')) { $missing += 'OpenJS.NodeJS.LTS' }
if ($missing.Count) {
  if ($InstallTools -and (Have 'winget')) {
    foreach ($id in $missing) { Run 'winget' @('install', '--id', $id, '-e', '--accept-source-agreements', '--accept-package-agreements') }
    RefreshPath
  } else {
    Fail ("Missing: " + ($missing -join ', ') + ". Install Git (https://git-scm.com) and Node.js LTS (https://nodejs.org), or run again with -InstallTools, then open a new PowerShell window.")
  }
}
$nodeVer = (& node -v).TrimStart('v')
if ([int]($nodeVer.Split('.')[0]) -lt 18) { Fail "Node.js $nodeVer is too old; install Node.js 18 or newer (LTS)." }
Write-Host "git  $((& git --version) -replace 'git version ', '')"
Write-Host "node $nodeVer, npm $(& npm -v)"

# ---------- 2. source ----------
if (Test-Path (Join-Path $Target '.git')) {
  Step "2/5  Updating the working copy in $Target"
  Push-Location $Target
  $dirty = & git status --porcelain
  if ($dirty) { Pop-Location; Fail "The working copy has changes that are not committed. Commit (or stash) them first, then run again." }
  Run 'git' @('pull', '--ff-only')
  Run 'git' @('fetch', '--tags')
} else {
  Step "2/5  Cloning the source to $Target"
  $parent = Split-Path -Parent $Target
  if ($parent -and -not (Test-Path $parent)) { New-Item -ItemType Directory -Force $parent | Out-Null }
  Run 'git' @('clone', $Source, $Target)
  Push-Location $Target
}
$version = (Get-Content 'package.json' -Raw | ConvertFrom-Json).version
Write-Host "version $version, commit $(& git log --oneline -1)"

# ---------- 3. libraries ----------
Step '3/5  Installing libraries (npm) - the first time downloads ~300 MB'
if (Test-Path 'node_modules') { Run 'npm' @('install', '--no-audit', '--no-fund') }
else { Run 'npm' @('ci', '--no-audit', '--no-fund') }

# ---------- 4. build ----------
$out = "dist-$version"
if ($NoBuild) { Step '4/5  Build skipped (-NoBuild)' }
else {
  Step "4/5  Building the app into $out (a few minutes)"
  Run 'npm' @('run', 'dist:win', '--', "-c.directories.output=$out")
}

# ---------- 5. self-test ----------
if ($NoTest) { Step '5/5  Self-test skipped (-NoTest)' }
else {
  Step '5/5  Self-test of the AI connection (uses a temporary folder, no real notes)'
  Run 'node' @('tests/mcp.js')
}

Pop-Location
$exe = Join-Path $Target "$out\win-unpacked\Lumen Notes.exe"
Write-Host ''
Write-Host 'Done.' -ForegroundColor Green
if (-not $NoBuild) {
  Write-Host "App        : $exe"
  Write-Host "Portable   : $(Join-Path $Target "$out\Lumen-Notes-$version-portable.exe")"
}
Write-Host "Run from source : cd `"$Target`"; npm start"
Write-Host "After changes   : git commit, then  git push origin master --tags   (the vault copy is updated; the other PC does git pull)"
Write-Host "AI connection   : open the app > Settings > AI connection > Copy command, and run it once on this PC."
