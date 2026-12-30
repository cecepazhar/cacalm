@echo off
rem Build CACalm as MSIX for Microsoft Store + local test install.
rem Steps: substitute manifest from identity.env -> tauri build (no NSIS) ->
rem        stage CACalm.exe + Assets -> winapp package.
setlocal enabledelayedexpansion
set "ROOT=C:\Product\cacalm"
set "MSIX=%ROOT%\packaging\msix"
set "STAGE=%MSIX%\dist"
rem cargo target dir may be redirected globally (~/.cargo/config.toml target-dir)
set "TARGET="
for /f "usebackq delims=" %%T in (`powershell -NoProfile -Command "$m = cargo metadata --format-version 1 --no-deps --manifest-path '%ROOT%\Cargo.toml' | ConvertFrom-Json; $m.target_directory"`) do set "TARGET=%%T"
if not defined TARGET set "TARGET=%ROOT%\crates\calm-app\target"
set "TARGET=%TARGET%\release"

rem --- 1) load identity
for /f "usebackq eol=# tokens=1,* delims==" %%A in ("%MSIX%\identity.env") do (
  if not "%%A"=="" set "%%A=%%B"
)
if "%VERSION%"=="" set "VERSION=1.1.14.0"
if "%PUB_DISPLAY%"=="" set "PUB_DISPLAY=Cecep Saeful Azhar Hidayat"

rem --- 2) substitute manifest (UTF-8, no BOM)
python "%MSIX%\make_manifest.py"
if errorlevel 1 exit /b 1
echo [1/4] manifest written for %PKG_NAME% %VERSION%

rem --- 3) build release exe (skip NSIS/MSI bundling)
if /I "%~1"=="--repack" goto :stage
if /I "%~2"=="--repack" goto :stage
call "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat" >nul || exit /b 1
cd /d "%ROOT%\crates\calm-app"
call "%ROOT%\frontend\node_modules\.bin\tauri.cmd" build --no-bundle
if errorlevel 1 exit /b 1
:stage
if not exist "%TARGET%\calm-app.exe" (
  echo [ERROR] %TARGET%\calm-app.exe not found
  exit /b 1
)
echo [2/4] release exe ready

rem --- 4) stage
if exist "%STAGE%" rmdir /s /q "%STAGE%"
mkdir "%STAGE%\Assets"
copy /Y "%TARGET%\calm-app.exe" "%STAGE%\CACalm.exe" >nul
xcopy /E /I /Q /Y "%MSIX%\Assets" "%STAGE%\Assets" >nul
copy /Y "%MSIX%\appxmanifest.xml" "%STAGE%\appxmanifest.xml" >nul
echo [3/4] staged %STAGE%

rem --- 5) pack
cd /d "%MSIX%"
if /I "%~1"=="--sign" (
  if not exist "%MSIX%\devcert.pfx" (
    winapp cert generate --if-exists skip
    if errorlevel 1 exit /b 1
  )
  winapp package "%STAGE%" --manifest "%STAGE%\appxmanifest.xml" --cert "%MSIX%\devcert.pfx"
) else (
  winapp package "%STAGE%" --manifest "%STAGE%\appxmanifest.xml" --no-sign
)
if errorlevel 1 exit /b 1
echo [4/4] done
dir /b "%MSIX%\*.msix" "%MSIX%\*.msixbundle" 2>nul
endlocal
