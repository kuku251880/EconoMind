param([string]$Destination = $PSScriptRoot, [string]$Compiler = "gcc")
$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $PSScriptRoot
try {
    $projectPython = Join-Path $PSScriptRoot '.venv-desktop/Scripts/python.exe'
    npm.cmd --prefix frontend run build:desktop
    if ($LASTEXITCODE) { throw 'Desktop frontend build failed' }
    $stage = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
    New-Item -ItemType Directory -Path $stage | Out-Null
    $frame = Join-Path $stage 'economind_preview_frame.dll'
    & $Compiler -D_WIN32_WINNT=0x0A00 -O2 -Wall -Wextra -shared -o $frame desktop_webview/runtime/frame.c -lcomctl32 -luser32
    if ($LASTEXITCODE) { throw 'Desktop frame compilation failed' }
    & $projectPython -m PyInstaller --noconfirm --windowed --onefile --manifest "${PSScriptRoot}/desktop_webview/runtime/EconoMind.manifest" --name EconoMind --paths . --add-binary "$frame;." --specpath $stage --workpath "$stage/work" --distpath $Destination --add-data "${PSScriptRoot}/frontend/dist-desktop;desktop_webview/assets" --add-data "${PSScriptRoot}/desktop_webview/core/snapshots;desktop_webview/core/snapshots" --add-data "${PSScriptRoot}/frontend/src/catalog;frontend/src/catalog" desktop_webview/main.py
    if ($LASTEXITCODE) { throw 'Desktop package failed' }
} finally { Pop-Location }
