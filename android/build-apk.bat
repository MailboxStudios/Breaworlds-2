@echo off
cd /d "%~dp0"
echo Building Breaworlds 2.apk...
where gradle >nul 2>nul
if %errorlevel% neq 0 (
  echo Gradle was not found in PATH. Open the "android" folder in Android Studio or push to GitHub to build via Actions!
  pause
  exit /b 1
)
call gradle :app:assembleRelease
if %errorlevel% neq 0 (
  echo Build failed.
  pause
  exit /b 1
)
copy /y "app\build\outputs\apk\release\Breaworlds 2.apk" "..\Breaworlds 2.apk" >nul
echo Built Breaworlds 2.apk successfully!
pause
