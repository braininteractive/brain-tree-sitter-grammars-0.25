<# : wrapper for an embedded PowerShell script
@echo off
setlocal
if "%%~1"=="" (
  echo usage: %%~nx0 NAME
  exit /b 1
)
powershell -NoProfile -Command "$name = %%~1; iex ((gc %%~f0) -join [char]10)"
exit /b %%ERRORLEVEL%%
#>
param([string]$Name = $env:USERNAME)
if ($Name) { Write-Host ("Hello, {0}" -f $Name) }
foreach ($i in 1..3) { Write-Output $i }
