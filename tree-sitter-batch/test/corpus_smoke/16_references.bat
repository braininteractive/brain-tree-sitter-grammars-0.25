@echo off
setlocal enabledelayedexpansion
set "base=%~dp0"
set "name=%~n0"
echo %base:~0,-1% %name:.=_% %ProgramFiles(x86)% %1 %~2 %~$PATH:3
set "list=a b c"
set "list2=!list: =,!"
echo !list2! !list:~1,2! !name:*_=!

for /f "tokens=1,2" %%a in ('dir /b ^| find /v "x" 2^>nul') do echo %%a %%b
for /f "usebackq tokens=*" %%a in (`type "%~dp0list.txt" ^& echo end`) do echo %%a
for /f "usebackq" %%a in ('literal text %name%') do echo %%a
for /f "usebackq" %%a in ("%base%file name.txt") do echo %%a
for /f %%a in ("a string with spaces") do echo %%a
for /f %%a in (list.txt) do echo %%a
for /f %%a in ('java -version 2^>^&1') do echo %%a
if exist x (
    for /f %%a in ('ver') do (
        echo %%a
    )
)
