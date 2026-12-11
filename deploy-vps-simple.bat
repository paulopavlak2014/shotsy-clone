@echo off
chcp 65001 >nul
title Shotsy Clone - Deploy VPS

echo ============================================
echo  Shotsy Clone - Deploy VPS
echo ============================================
echo.

set VPS_IP=179.188.57.50
set VPS_USER=root
set ADMIN_PASS=MudeEstaSenha123!

echo VPS: %VPS_IP%
echo Usuario: %VPS_USER%
echo.
echo Digite a senha da VPS quando solicitado: P@vlak2009
echo.

ssh %VPS_USER%@%VPS_IP% "cd /root && git clone https://github.com/paulopavlak2014/shotsy-clone.git 2>/dev/null || (cd shotsy-clone && git pull) && cd shotsy-clone && bash deploy-vps.sh"

if errorlevel 1 (
    echo.
    echo ERRO: Deploy falhou.
    pause
    exit /b 1
)

echo.
echo ============================================
echo  DEPLOY CONCLUIDO!
echo ============================================
echo.
echo Acessos:
echo   App:      http://%VPS_IP%
echo   Admin:    http://%VPS_IP%/admin
echo   Senha:    %ADMIN_PASS%
echo   Health:   http://%VPS_IP%/api/health
echo.
echo Credenciais salvas na VPS: /root/shotsy-credentials.txt
echo.
pause