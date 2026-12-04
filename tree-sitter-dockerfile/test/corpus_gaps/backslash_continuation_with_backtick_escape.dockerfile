# escape=`
# With the backtick escape a trailing backslash is text, but the grammar still
# reads it as a line continuation: this parses WITHOUT error, with the second
# RUN line inside the first command.
FROM mcr.microsoft.com/windows/nanoserver:ltsc2022
RUN dir C:\
RUN echo next
