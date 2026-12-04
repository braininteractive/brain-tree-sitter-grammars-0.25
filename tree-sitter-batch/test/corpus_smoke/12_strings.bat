@echo off
setlocal EnableDelayedExpansion
set "TEXT=The quick brown fox"
echo Substring: %TEXT:~4,5%
echo Last three: %TEXT:~-3%
echo Replace: %TEXT:quick=slow%
echo Remove spaces: %TEXT: =%
set "NAME=report.final.txt"
echo Delayed replace: !NAME:.txt=.bak!
set /a "BITS=(1 << 4) | 3", "MOD=17 %% 5"
set /p ANSWER=Continue [y/n]? 
if /i "!ANSWER!"=="y" (echo Continuing) else (echo Stopping)
echo %DATE% %TIME%
endlocal
