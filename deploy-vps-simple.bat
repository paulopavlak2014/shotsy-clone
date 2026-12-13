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
echo A senha sera pedida pelo SSH (nenhuma senha fica neste arquivo).
echo.

ssh %VPS_USER%@%VPS_HOST% "cd /root/shotsy-clone 2>/dev/null || { cd /root && git clone https://github.com/paulopavlak2014/shotsy-clone.git shotsy-clone && cd shotsy-clone; }; git fetch origin && git reset --hard origin/master; chmod +x deploy-vps.sh; bash deploy-vps.sh"

echo.
echo Concluido. Senha do admin: variavel ADMIN_PASSWORD no .env da VPS.
pause
