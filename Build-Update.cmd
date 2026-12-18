@echo off
cd /d "%~dp0"
set "LOT_LENS_BUILD_TEMP=D:\LotLensBuildTemp"
if not exist "%LOT_LENS_BUILD_TEMP%" mkdir "%LOT_LENS_BUILD_TEMP%"
set "TEMP=%LOT_LENS_BUILD_TEMP%"
set "TMP=%LOT_LENS_BUILD_TEMP%"
node "%~dp0Build-Update.mjs"
set "BUILD_EXIT=%ERRORLEVEL%"
if not "%BUILD_EXIT%"=="0" echo Build stopped. Read the message above. Nothing was published.
pause
exit /b %BUILD_EXIT%
