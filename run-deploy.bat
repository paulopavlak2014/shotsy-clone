@echo off
chcp 65001 >nul
echo ============================================
echo  Shotsy Clone - Deploy VPS Direto
echo ============================================
echo.
echo VPS: 179.188.57.50
echo Usuario: root
echo.
echo Iniciando deploy (vai pedir senha: P@vlak2009)...
echo.

:: Comando SSH simples - vai pedir senha interativamente
ssh root@179.188.57.50 "cd /root && git clone https://github.com/paulopavlak2014/shotsy-clone.git 2>/dev/null; cd shotsy-clone; git pull; bash deploy-vps.sh"

echo.
if errorlevel 1 (
    echo ERRO: Deploy falhou (codigo %errorlevel%)
) else (
    echo ============================================
    echo  DEPLOY CONCLUIDO!
    echo ============================================
    echo.
    echo Acessos:
    echo   App:      http://179.188.57.50
    echo   Admin:    http://179.188.57.50/admin
    echo   Senha:    MudeEstaSenha123!
    echo   Health:   http://179.188.57.50/api/health
)
pause