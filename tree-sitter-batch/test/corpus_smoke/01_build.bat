@echo off
rem Build driver for the sample project.
setlocal

set "ROOT=%~dp0"
set "CONFIG=Release"
set BUILD_DIR=%ROOT%out\%CONFIG%

if not exist "%BUILD_DIR%" mkdir "%BUILD_DIR%"

pushd "%BUILD_DIR%"
cmake -G "Ninja" -DCMAKE_BUILD_TYPE=%CONFIG% "%ROOT%" || goto :fail
cmake --build . --parallel && echo Build succeeded.
popd

endlocal
exit /b 0

:fail
echo Configure step failed with code %ERRORLEVEL%. 1>&2
popd
endlocal
exit /b 1
