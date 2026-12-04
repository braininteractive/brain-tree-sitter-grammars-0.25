:: Comment lines with a double colon.
@echo off
REM Upper-case REM comment
rem lower-case rem comment with symbols < > | & are fine
:: another comment
echo after comments & rem trailing comment
:label_one
echo at label one
goto :label_two
:label_two
echo at label two
