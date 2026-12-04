@echo off
setlocal EnableDelayedExpansion

set COUNT=0
set "LIST="
for %%F in (*.txt *.log) do (
    set /a COUNT+=1
    set "LIST=!LIST! %%~nF"
    echo [!COUNT!] %%~nxF
)
echo Found !COUNT! files:!LIST!

set "ITEM[0]=alpha"
set "ITEM[1]=beta"
for /l %%i in (0,1,1) do echo Item %%i is !ITEM[%%i]!

endlocal & set "LAST_COUNT=%COUNT%"
