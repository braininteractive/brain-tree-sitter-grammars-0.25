@echo off
set /a N=7

if %N% GTR 5 (
    echo N is greater than five
) else if %N% EQU 5 (
    echo N is five
) else (
    echo N is small
)

if not defined HOME set "HOME=%USERPROFILE%"
if exist "%HOME%\.config\" (echo config dir present) else (echo no config dir)
if /i "%PROCESSOR_ARCHITECTURE%"=="AMD64" (set ARCH=x64) else (set ARCH=x86)
if "%~1" NEQ "" if "%~2" NEQ "" echo two arguments given

if errorlevel 1 (
    echo previous command failed
)
if not errorlevel 1 echo previous command succeeded
if %ERRORLEVEL% neq 0 exit /b %ERRORLEVEL%
