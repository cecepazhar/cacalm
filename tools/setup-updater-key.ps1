# One-time setup of the key that signs automatic updates. Run it yourself, once:
#
#   powershell -ExecutionPolicy Bypass -File tools\setup-updater-key.ps1
#
# It asks for a password, creates the key pair in %USERPROFILE%\.tauri, stores the private
# key and password as GitHub Actions secrets, and writes the public key to tauri.conf.json.
#
# BACK UP the .key file and the password. If they are lost, installed copies can never be
# updated automatically again. Never commit the .key file.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$repo = 'cecepazhar/cacalm'
$key = Join-Path $env:USERPROFILE '.tauri\cacalm-updater.key'
$conf = Join-Path $root 'crates\calm-app\tauri.conf.json'
$tauri = Join-Path $root 'frontend\node_modules\.bin\tauri.cmd'

if (-not (Test-Path $tauri)) { throw 'Run "npm install" in frontend first.' }
if (Test-Path $key) { throw "$key already exists. Replacing it would cut off installed copies." }
$text = [IO.File]::ReadAllText($conf)
if ($text -notmatch '"pubkey": ""') { throw 'tauri.conf.json already has an updater key.' }

New-Item -ItemType Directory -Force (Split-Path $key) | Out-Null
& $tauri signer generate -w $key
if ($LASTEXITCODE -ne 0) { throw 'Key generation failed.' }

$pub = (Get-Content "$key.pub" -Raw).Trim()
[IO.File]::WriteAllText($conf, $text.Replace('"pubkey": ""', "`"pubkey`": `"$pub`""))
Write-Host 'Public key written to tauri.conf.json.'

# cmd redirection keeps the file byte-exact; the password is typed into gh's own prompt.
cmd /c "gh secret set TAURI_SIGNING_PRIVATE_KEY --repo $repo < `"$key`""
if ($LASTEXITCODE -ne 0) { throw 'Could not store TAURI_SIGNING_PRIVATE_KEY on GitHub.' }
Write-Host 'Type the same password once more, for GitHub:'
gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD --repo $repo
if ($LASTEXITCODE -ne 0) { throw 'Could not store TAURI_SIGNING_PRIVATE_KEY_PASSWORD on GitHub.' }

Write-Host ''
Write-Host "Done. Back up $key and its password, then commit tauri.conf.json."
