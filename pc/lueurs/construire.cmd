@echo off
cd /d "%~dp0"
set "CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%CSC%" set "CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
"%CSC%" /nologo /codepage:65001 /optimize+ /target:winexe /out:NocturneLueurs.exe NocturneLueurs.cs
if errorlevel 1 (echo La construction a rate.) else (echo NocturneLueurs.exe est pret.)
