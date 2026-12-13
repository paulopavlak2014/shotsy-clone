@echo off
chcp 65001 >nul
echo ============================================
echo  Shotsy Clone - Deploy VPS
echo ============================================
echo.

if "%VPS_HOST%"=="" set VPS_HOST=179.188.57.50
if "%VPS_USER%"=="" set VPS_USER=root

echo VPS: %VPS_HOST%
echo Usuario: %VPS_USER%
echo.
echo Nenhuma credencial fica neste arquivo:
echo   - o SSH pede a senha (ou usa sua chave);
echo   - ADMIN_PASSWORD vem do .env da VPS.
echo.

ssh %VPS_USER%@%VPS_HOST% "cd /root/shotsy-clone 2>/dev/null || { cd /root && git clone https://github.com/paulopavlak2014/shotsy-clone.git shotsy-clone && cd shotsy-clone; }; git fetch origin && git reset --hard origin/master; chmod +x deploy-vps.sh; bash deploy-vps.sh"

echo.
pause
