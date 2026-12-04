@echo off
setlocal enabledelayedexpansion
for /d %%D in ("%~dp0*") do (
    if exist "%%D\build.cmd" (
        pushd "%%D"
        call build.cmd
        if !errorlevel! neq 0 (
            echo Build failed in %%~nxD
            popd
            exit /b 1
        )
        popd
    ) else (
        for /r "%%D" %%F in (*.tmp) do del /q "%%F"
    )
)
@(
    echo all projects built
)
endlocal
