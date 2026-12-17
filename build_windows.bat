@echo off
call "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat" || exit /b 1
cd /d C:\Product\cacalm\crates\calm-app
..\..\frontend\node_modules\.bin\tauri.cmd build --bundles nsis
echo Tauri build exit: %ERRORLEVEL%
