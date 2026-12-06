@echo off
rem CRLF line endings throughout.
set "TARGET=%~1"
if "%TARGET%"=="" set TARGET=all
for %%t in (clean build test) do (
    if /i "%TARGET%"=="%%t" call :run %%t
    if /i "%TARGET%"=="all" call :run %%t
)
goto :eof

:run
echo Running %1 ...
exit /b 0
