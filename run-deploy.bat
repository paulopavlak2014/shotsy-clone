@echo off
chcp 65001 >nul
echo ============================================
echo  Shotsy Clone - Deploy VPS Direto
echo ============================================
echo.

if "%VPS_HOST%"=="" set VPS_HOST=179.188.57.50

echo Host: %VPS_HOST%
echo Usuario: root
echo.
echo A senha sera pedida pelo SSH (nenhuma senha fica neste arquivo).
echo.

ssh root@%VPS_HOST% "cd /root/shotsy-clone 2>/dev/null || { cd /root && git clone https://github.com/paulopavlak2014/shotsy-clone.git shotsy-clone && cd shotsy-clone; }; git fetch origin && git reset --hard origin/master; chmod +x deploy-vps.sh; bash deploy-vps.sh"

echo.
if errorlevel 1 (
    echo ERRO: Deploy falhou ^(codigo %errorlevel%^)
) else (
    echo ============================================
    echo  DEPLOY CONCLUIDO
    echo ============================================
    echo.
    echo   App:    http://%VPS_HOST%
    echo   Admin:  http://%VPS_HOST%/admin
    echo   Health: http://%VPS_HOST%/api/health
    echo.
    echo   A senha do admin esta em ADMIN_PASSWORD no .env da VPS.
)
pause
