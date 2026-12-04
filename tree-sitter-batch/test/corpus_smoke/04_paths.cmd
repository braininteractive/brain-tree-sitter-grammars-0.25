@echo off
rem Path modifiers on the script and on loop variables.
echo Script drive : %~d0
echo Script folder: %~dp0
echo Script name  : %~n0
echo Full path    : %~f0
echo Extension    : %~x0
echo Short path   : %~s0

for %%A in ("%~dp0..\lib\*.jar") do (
    echo %%~nxA  size=%%~zA  time=%%~tA
)

for %%P in (java.exe) do set "JAVA_FOUND=%%~$PATH:P"
if "%JAVA_FOUND%"=="" (
    echo java.exe was not found on PATH
) else (
    echo Using "%JAVA_FOUND%"
)
