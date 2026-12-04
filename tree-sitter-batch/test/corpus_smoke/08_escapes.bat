@echo off
rem Carets escape special characters and continue lines.
echo Redirect sign: ^> and pipe ^| and ampersand ^&
echo Percent sign: 100%%
echo Parentheses ^(inside^) text
set "MSG=Hello ^& welcome"
echo %MSG%

xcopy "src" "dist" ^
    /e ^
    /i ^
    /y

call :log one ^
two three
goto :eof

:log
echo LOG: %*
exit /b 0
