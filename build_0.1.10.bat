@echo off
call "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat" || exit /b 1
cd /d C:\Product\cacalm\frontend
call npm ci || exit /b 2
call npm run check || exit /b 3
call npm run build || exit /b 4
cd /d C:\Product\cacalm\crates\calm-app
call ..\..\frontend\node_modules\.bin\tauri.cmd build --bundles nsis || exit /b 5
echo BUILD_OK
