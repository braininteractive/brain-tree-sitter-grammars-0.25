# syntax=docker/dockerfile:1
# escape=`

FROM mcr.microsoft.com/windows/servercore:ltsc2022
SHELL ["powershell", "-Command", "$ErrorActionPreference = 'Stop';"]
ENV TOOLS_HOME C:\tools
ENV APP_HOME=C:\app `
    APP_MODE=release
RUN New-Item -ItemType Directory -Path $env:APP_HOME; `
    # create the log folder too
    New-Item -ItemType Directory -Path C:\logs; `
    Write-Host "done `"ok`""
COPY --link -- app.ps1 C:\app\
WORKDIR C:\app
ENV GREETING='it\'s' NAME='a\'b''
CMD ["powershell", "-File", "C:\\app\\app.ps1"]
RUN Write-Host `
