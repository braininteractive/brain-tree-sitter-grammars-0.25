@echo off
setlocal

for /f "usebackq tokens=1,2 delims==" %%K in ("%~dp0settings.ini") do (
    set "CFG_%%K=%%L"
)

for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do set "IP=%%a"

for /f "skip=1 eol=; tokens=*" %%L in (data.csv) do echo Line: %%L

for /f "delims=" %%v in ('ver') do set "WINVER=%%v"

for /f "usebackq delims=" %%d in (`git rev-parse --short HEAD 2^>nul`) do set "REV=%%d"

echo IP=%IP% VER=%WINVER% REV=%REV%
endlocal
