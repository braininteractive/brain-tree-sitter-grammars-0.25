@echo off
setlocal

call :add 3 4 RESULT
echo 3 + 4 = %RESULT%
call :upper "hello world" UP
echo %UP%
call "%~dp0helper.cmd" --quiet
call set "INDIRECT=%%PATH%%"
goto :end

:add
setlocal
set /a "SUM=%~1 + %~2"
endlocal & set "%~3=%SUM%"
exit /b 0

:upper
set "%~2=%~1"
exit /b

:end
endlocal
