@echo off
setlocal enableextensions

:parse_args
if "%~1"=="" goto :args_done
if /i "%~1"=="--help" goto :usage
if /i "%~1"=="-v" (
    set VERBOSE=1
    shift
    goto :parse_args
)
if /i "%~1"=="--out" (
    set "OUT_DIR=%~2"
    shift
    shift
    goto :parse_args
)
echo Unknown option: %1
goto :usage

:args_done
if defined VERBOSE echo Output directory: "%OUT_DIR%"
endlocal
goto :eof

:usage
echo Usage: %~nx0 [--help] [-v] [--out DIR]
exit /b 2
