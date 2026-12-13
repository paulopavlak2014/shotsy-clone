<# 
.SYNOPSIS
    Deploy automatizado do Shotsy Clone na VPS via SSH.NET
.DESCRIPTION
    Usa a biblioteca Renci.SshNet (SSH.NET) para conectar na VPS e executar o deploy completo
.NOTES
    Requer: PowerShell 5.1+ ou PowerShell 7+
    Baixa automaticamente o NuGet Renci.SshNet se necessário
#>

param(
    [string]$VpsIp = $(if ($env:VPS_HOST) { $env:VPS_HOST } else { "179.188.57.50" }),
    [string]$VpsUser = $(if ($env:VPS_USER) { $env:VPS_USER } else { "root" }),
    # Nunca deixe a senha no arquivo: use $env:VPS_PASSWORD ou chave SSH.
    [string]$VpsPass = $env:VPS_PASSWORD,
    [string]$Domain = "",
    # Idem: defina $env:ADMIN_PASSWORD antes de rodar em produção.
    [string]$AdminPassword = $env:ADMIN_PASSWORD,
    [bool]$UsePostgres = $false
)

$ErrorActionPreference = "Stop"

# Cores para output
function Write-Log { param([string]$msg) Write-Host "[$(Get-Date -Format 'HH:mm:ss')] $msg" -ForegroundColor Green }
function Write-Warn { param([string]$msg) Write-Host "[$(Get-Date -Format 'HH:mm:ss')] ⚠ $msg" -ForegroundColor Yellow }
function Write-Error { param([string]$msg) Write-Host "[$(Get-Date -Format 'HH:mm:ss')] ✗ $msg" -ForegroundColor Red; exit 1 }

Write-Log "=== Shotsy Clone - Deploy Automatizado VPS ==="
Write-Log "VPS: $VpsIp | User: $VpsUser | Domain: $($Domain -or 'IP direto') | Postgres: $UsePostgres"

# ============================================
# BAIXAR E CARREGAR SSH.NET (Renci.SshNet)
# ============================================
$sshNetDll = "$env:TEMP\Renci.SshNet.dll"
if (-not (Test-Path $sshNetDll)) {
    Write-Log "Baixando Renci.SshNet (SSH.NET)..."
    try {
        $wc = New-Object System.Net.WebClient
        # Download direto do DLL da versão 2023.0.0 via NuGet CDN
        $wc.DownloadFile("https://globalcdn.nuget.org/packages/renci.sshnet.2023.0.0/lib/netstandard2.0/Renci.SshNet.dll", $sshNetDll)
        Write-Log "Renci.SshNet baixado em $sshNetDll"
    } catch {
        Write-Warn "Falha no CDN NuGet, tentando GitHub releases..."
        try {
            $wc.DownloadFile("https://github.com/sshnet/SSH.NET/releases/download/2023.0.0/Renci.SshNet.dll", $sshNetDll)
            Write-Log "Renci.SshNet baixado do GitHub"
        } catch {
            Write-Error "Falha ao baixar SSH.NET de todas as fontes: $_"
        }
    }
} else {
    Write-Log "Renci.SshNet já disponível"
}

Add-Type -Path $sshNetDll

# ============================================
# FUNÇÕES AUXILIARES SSH
# ============================================
function New-SshClient {
    param($ip, $user, $pass)
    $connInfo = New-Object Renci.SshNet.PasswordConnectionInfo($ip, 22, $user, $pass)
    $client = New-Object Renci.SshNet.SshClient($connInfo)
    $client.Connect()
    return $client
}

function Invoke-SshCommand {
    param($client, [string]$cmd, [int]$timeout = 300)
    Write-Log "EXEC: $cmd"
    $cmdObj = $client.CreateCommand($cmd)
    $cmdObj.CommandTimeout = New-Object TimeSpan(0, 0, $timeout)
    $result = $cmdObj.Execute()
    if ($result.ExitStatus -ne 0) {
        Write-Warn "Exit code: $($result.ExitStatus)"
        Write-Warn "STDERR: $($result.Error)"
    }
    if ($result.Result) { Write-Log "OUT: $($result.Result.Trim())" }
    return $result
}

function Copy-FileToVps {
    param($client, [string]$localPath, [string]$remotePath)
    Write-Log "COPY: $localPath -> $remotePath"
    $scp = New-Object Renci.SshNet.ScpClient($client.ConnectionInfo)
    $scp.Connect()
    $scp.Upload($localPath, $remotePath)
    $scp.Disconnect()
}

# ============================================
# CONECTAR NA VPS
# ============================================
Write-Log "Conectando na VPS $VpsIp..."
$ssh = New-SshClient $VpsIp $VpsUser $VpsPass
if (-not $ssh.IsConnected) { Write-Error "Falha ao conectar na VPS" }
Write-Log "✅ Conectado!"

# ============================================
# PREPARAR SCRIPT DE DEPLOY REMOTO
# ============================================
$jwtSecret = [System.Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Maximum 256 }))
$postgresPass = if ($UsePostgres) { [System.Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Maximum 256 })) } else { "" }

$deployScript = @"
#!/bin/bash
set -e

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

log() { echo -e "\${GREEN}[INFO]\${NC} \$1"; }
warn() { echo -e "\${YELLOW}[WARN]\${NC} \$1"; }
error() { echo -e "\${RED}[ERROR]\${NC} \$1"; exit 1; }

DOMAIN="$Domain"
ADMIN_PASSWORD="$AdminPassword"
JWT_SECRET="$jwtSecret"
POSTGRES_PASSWORD="$postgresPass"
USE_POSTGRES=$UsePostgres

log "=== Iniciando deploy Shotsy Clone ==="

# 1. Atualizar sistema
log "Atualizando sistema..."
apt update && apt upgrade -y

# 2. Instalar dependências
log "Instalando Docker, Docker Compose, Git, Certbot..."
apt install -y docker.io docker-compose git curl wget certbot python3-certbot-nginx ufw htop nginx
systemctl enable docker && systemctl start docker

# 3. Clonar repo
log "Clonando repositório..."
cd /root
if [ -d "shotsy-clone" ]; then
    cd shotsy-clone && git pull origin master
else
    git clone https://github.com/paulopavlak2014/shotsy-clone.git
    cd shotsy-clone
fi

# 4. Criar .env
log "Configurando .env..."
cat > .env << EOF
ADMIN_PASSWORD=$ADMIN_PASSWORD
JWT_SECRET=$JWT_SECRET
EOF

if [ "$USE_POSTGRES" = "true" ]; then
    cat >> .env << EOF
DATABASE_URL=postgresql://shotsy:\$POSTGRES_PASSWORD@postgres:5432/shotsy
POSTGRES_PASSWORD=\$POSTGRES_PASSWORD
POSTGRES_USER=shotsy
POSTGRES_DB=shotsy
REDIS_URL=redis://redis:6379
EOF
else
    echo "DATABASE_URL=file:/data/shotsy.db" >> .env
fi

cat >> .env << EOF
EXPO_PUBLIC_API_URL=https://\${DOMAIN:-localhost}/api
NODE_ENV=production
EOF

# 5. Ajustar nginx para domínio
if [ -n "\$DOMAIN" ] && [ "\$DOMAIN" != "shotsy.app" ]; then
    sed -i "s/server_name shotsy.app www.shotsy.app;/server_name \$DOMAIN www.\$DOMAIN;/" nginx.conf
fi

# 6. Subir containers
log "Subindo containers..."
if [ "\$USE_POSTGRES" = "true" ]; then
    docker compose --profile multiuser up -d --build
else
    docker compose up -d --build
fi

# 7. Aguardar health check
log "Aguardando aplicação..."
sleep 10
for i in {1..30}; do
    if curl -sf http://localhost/api/health > /dev/null; then
        log "✅ Aplicação saudável!"
        break
    fi
    echo -n "."
    sleep 2
done

# 8. Firewall
log "Configurando firewall..."
ufw allow 22/tcp; ufw allow 80/tcp; ufw allow 443/tcp; ufw --force enable

# 9. SSL (se domínio)
if [ -n "\$DOMAIN" ] && [ "\$DOMAIN" != "shotsy.app" ]; then
    log "Configurando SSL para \$DOMAIN..."
    docker compose stop shotsy
    certbot certonly --standalone -d \$DOMAIN -d www.\$DOMAIN --non-interactive --agree-tos --email admin@\$DOMAIN
    docker compose up -d
    log "✅ SSL configurado!"
fi

# 10. Resumo
IP=\$(curl -s ifconfig.me)
echo ""
echo "============================================"
echo -e "\${GREEN}✅ DEPLOY CONCLUÍDO!\${NC}"
echo "============================================"
echo "📱 App:      http://\${DOMAIN:-\$IP}"
echo "🛡️ Admin:    http://\${DOMAIN:-\$IP}/admin"
echo "🔑 Senha:    \$ADMIN_PASSWORD"
echo "🏥 Health:   http://\${DOMAIN:-\$IP}/api/health"
echo ""
echo "📋 Comandos:"
echo "  Logs:      docker compose logs -f shotsy"
echo "  Restart:   docker compose restart"
echo "  Update:    cd /root/shotsy-clone && git pull && docker compose up -d --build"
echo ""

# Salvar credenciais
cat > /root/shotsy-credentials.txt << CREDS
Shotsy Clone - Credenciais
==========================
Data: \$(date)
Domínio: \${DOMAIN:-"IP direto"}
Admin: http://\${DOMAIN:-\$IP}/admin
Senha: \$ADMIN_PASSWORD
JWT: \$JWT_SECRET
CREDS

if [ "\$USE_POSTGRES" = "true" ]; then
    echo "Postgres: \$POSTGRES_PASSWORD" >> /root/shotsy-credentials.txt
    echo "URL: postgresql://shotsy:\$POSTGRES_PASSWORD@postgres:5432/shotsy" >> /root/shotsy-credentials.txt
fi

chmod 600 /root/shotsy-credentials.txt
log "Credenciais em /root/shotsy-credentials.txt"
"@

# ============================================
# EXECUTAR DEPLOY NA VPS
# ============================================
Write-Log "Enviando e executando script de deploy..."
$remoteScriptPath = "/root/deploy-shotsy.sh"

# Escrever script remoto via SSH
$cmd = $ssh.CreateCommand("cat > $remoteScriptPath << 'ENDOFSCRIPT'\n$deployScript\nENDOFSCRIPT")
$cmd.Execute()

# Tornar executável e rodar
Invoke-SshCommand $ssh "chmod +x $remoteScriptPath"
Invoke-SshCommand $ssh "bash $remoteScriptPath" -timeout 600

# ============================================
# VERIFICAR RESULTADO
# ============================================
Write-Log "Verificando deploy..."
$health = Invoke-SshCommand $ssh "curl -sf http://localhost/api/health"
if ($health.ExitStatus -eq 0) {
    Write-Log "✅ DEPLOY CONCLUÍDO COM SUCESSO!"
    
    # Mostrar credenciais
    $creds = Invoke-SshCommand $ssh "cat /root/shotsy-credentials.txt"
    Write-Log "=== CREDENCIAIS ==="
    Write-Host $creds.Result
    
    $ip = Invoke-SshCommand $ssh "curl -s ifconfig.me"
    Write-Log ""
    Write-Log "🌐 ACESSOS:"
    Write-Log "   App:      http://$($Domain -or $ip.Result)"
    Write-Log "   Admin:    http://$($Domain -or $ip.Result)/admin"
    Write-Log "   Senha:    $AdminPassword"
    Write-Log "   Health:   http://$($Domain -or $ip.Result)/api/health"
} else {
    Write-Error "Deploy pode ter falhado. Verifique logs: docker compose logs -f shotsy"
}

$ssh.Disconnect()
Write-Log "=== FIM ==="
