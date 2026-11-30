@echo off
cd /d "%~dp0"
echo El programa requiere la biblioteca gratuita cryptography para cifrar la firma.
choice /M "Instalar la biblioteca y continuar"
if errorlevel 2 exit /b 0
py -3 -m pip install --user cryptography
if errorlevel 1 goto error
py -3 backup_windows.py --install
if errorlevel 1 goto error
exit /b 0
:error
pause
exit /b 1
