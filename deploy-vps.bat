@echo off
chcp 65001 >nul
title Shotsy Clone - Deploy VPS

echo ============================================
echo  Shotsy Clone - Deploy Automatizado VPS
echo ============================================
echo.

set VPS_IP=179.188.57.50
set VPS_USER=root
set VPS_PASS=P@vlak2009
set DOMAIN=
set ADMIN_PASS=MudeEstaSenha123!
set USE_PG=false

echo VPS: %VPS_IP%
echo Usuario: %VPS_USER%
echo Dominio: %DOMAIN%
echo Postgres: %USE_PG%
echo.

echo [1/3] Abrindo conexao SSH mestra (pedira senha uma vez)...
echo.

:: Abrir conexao mestra em background
set CTRL_PATH=C:\Temp\ssh_mux_%VPS_USER%_at_%VPS_IP%_22
ssh -o ControlMaster=auto -o ControlPath="%CTRL_PATH%" -o ControlPersist=10m -N -f %VPS_USER%@%VPS_IP%

if errorlevel 1 (
    echo ERRO: Falha ao abrir conexao SSH. Verifique senha e conectividade.
    pause
    exit /b 1
)

echo Conexao mestra estabelecida.
echo.

echo [2/3] Executando deploy na VPS...
echo.

:: Comando unico que faz tudo
ssh -o ControlPath="%CTRL_PATH%" %VPS_USER%@%VPS_IP% "cd /root && git clone https://github.com/paulopavlak2014/shotsy-clone.git 2>/dev/null || (cd shotsy-clone && git pull) && cd shotsy-clone && bash deploy-vps.sh"

if errorlevel 1 (
    echo.
    echo ERRO: Deploy falhou. Verifique logs acima.
    echo Fechando conexao mestra...
    ssh -o ControlPath="%CTRL_PATH%" -O exit %VPS_USER%@%VPS_IP% 2>nul
    pause
    exit /b 1
)

echo.
echo [3/3] Deploy concluido! Fechando conexao...
ssh -o ControlPath="%CTRL_PATH%" -O exit %VPS_USER%@%VPS_IP% 2>nul

echo.
echo ============================================
echo  DEPLOY CONCLUIDO COM SUCESSO!
echo ============================================
echo.
echo Acessos:
echo   App:      http://%VPS_IP%
echo   Admin:    http://%VPS_IP%/admin
echo   Senha:    %ADMIN_PASS%
echo   Health:   http://%VPS_IP%/api/health
echo.
echo Credenciais salvas na VPS em: /root/shotsy-credentials.txt
echo.
pause