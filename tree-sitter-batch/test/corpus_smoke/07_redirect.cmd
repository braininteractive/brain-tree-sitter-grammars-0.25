@echo off
dir /b /s *.c > files.txt 2>&1
type files.txt | sort | findstr /v /i "test" >> filtered.txt
echo appended line>>log.txt
find /c "TODO" < notes.txt
del temp.txt 2>nul
copy /y a.txt b.txt >nul 2>&1 && echo copied || echo copy failed
(
    echo first line
    echo second line
) > combined.txt
tasklist /fi "imagename eq notepad.exe" | find /i "notepad" >nul && echo running
echo error message 1>&2
