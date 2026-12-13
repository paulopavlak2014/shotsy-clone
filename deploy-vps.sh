#!/bin/bash
# ============================================
# Shotsy Clone - Deploy Script para VPS
# Rode na VPS: bash deploy-vps.sh
# ============================================

set -e

echo "🚀 Iniciando deploy do Shotsy Clone..."

# Cores
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

log() { echo -e "${GREEN}[INFO]${NC} $1"; }
warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
error() { echo -e "${RED}[ERROR]${NC} $1"; exit 1; }

# Verificar se é root
if [ "$EUID" -ne 0 ]; then
  error "Execute como root: sudo bash deploy-vps.sh"
fi

# ============================================
# CONFIGURAÇÕES
# ============================================
# Nenhum segredo fica no repositório: o script lê do ambiente ou do /root/.env.
DOMAIN="${DOMAIN:-shotsy.app}"     # domínio (ou vazio para usar IP)
ADMIN_PASSWORD="${ADMIN_PASSWORD:-}"  # obrigatório (>= 12 caracteres)
JWT_SECRET="${JWT_SECRET:-}"       # deixe vazio para gerar automaticamente
POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-}"  # vazio = single-user (SQLite)
USE_POSTGRES="${USE_POSTGRES:-false}"        # true = multi-user com PostgreSQL

if [ -z "$ADMIN_PASSWORD" ]; then
  if [ -f /root/.env ]; then
    # shellcheck disable=SC1091
    . /root/.env
  fi
fi
if [ -z "$ADMIN_PASSWORD" ]; then
  ADMIN_PASSWORD=$(head -c 18 /dev/urandom | base64 | tr -d '/+=' | head -c 18)
  echo "AVISO: ADMIN_PASSWORD não definida. Gerada uma senha forte."
  echo "       Guarde-a em /root/.env (ADMIN_PASSWORD=...)."
fi
if [ ${#ADMIN_PASSWORD} -lt 12 ]; then
  echo "ERRO: ADMIN_PASSWORD precisa ter ao menos 12 caracteres."
  exit 1
fi

# ============================================
# 1. ATUALIZAR SISTEMA
# ============================================
log "Atualizando sistema..."
apt update && apt upgrade -y

# ============================================
# 2. INSTALAR DEPENDÊNCIAS
# ============================================
log "Instalando Docker, Docker Compose, Git, Certbot..."
apt install -y \
  docker.io \
  docker-compose \
  git \
  curl \
  wget \
  certbot \
  python3-certbot-nginx \
  ufw \
  htop \
  nginx

# Habilitar Docker
systemctl enable docker
systemctl start docker

# ============================================
# 3. CLONAR REPOSITÓRIO
# ============================================
log "Clonando repositório..."
cd /root
if [ -d "shotsy-clone" ]; then
  log "Diretório existe, atualizando..."
  cd shotsy-clone
  git pull origin master
else
  git clone https://github.com/paulopavlak2014/shotsy-clone.git
  cd shotsy-clone
fi

# ============================================
# 4. CONFIGURAR .env
# ============================================
log "Configurando variáveis de ambiente..."

# Gerar JWT_SECRET se não fornecido
if [ -z "$JWT_SECRET" ]; then
  JWT_SECRET=$(openssl rand -hex 32)
  log "JWT_SECRET gerado automaticamente"
fi

# Gerar POSTGRES_PASSWORD se usar PostgreSQL
if [ "$USE_POSTGRES" = "true" ] && [ -z "$POSTGRES_PASSWORD" ]; then
  POSTGRES_PASSWORD=$(openssl rand -base64 32)
  log "POSTGRES_PASSWORD gerado automaticamente"
fi

cat > .env << EOF
# Shotsy Clone - Environment Variables
# Gerado automaticamente em $(date)

# ============================
# ADMIN & AUTH
# ============================
ADMIN_PASSWORD=$ADMIN_PASSWORD
JWT_SECRET=$JWT_SECRET

# ============================
# DATABASE
# ============================
EOF

if [ "$USE_POSTGRES" = "true" ]; then
  cat >> .env << EOF
# PostgreSQL (multi-user)
DATABASE_URL=postgresql://shotsy:$POSTGRES_PASSWORD@postgres:5432/shotsy
POSTGRES_PASSWORD=$POSTGRES_PASSWORD
POSTGRES_USER=shotsy
POSTGRES_DB=shotsy
EOF
else
  cat >> .env << EOF
# SQLite (single-user local)
DATABASE_URL=file:/data/shotsy.db
EOF
fi

cat >> .env << EOF

# ============================
# EXPO / APP CONFIG
# ============================
EXPO_PUBLIC_API_URL=https://$DOMAIN/api
NODE_ENV=production

# ============================
# REDIS (se multi-user)
# ============================
EOF

if [ "$USE_POSTGRES" = "true" ]; then
  cat >> .env << EOF
REDIS_URL=redis://redis:6379
EOF
fi

log "Arquivo .env criado"

# ============================================
# 5. AJUSTAR docker-compose.yml PARA DOMÍNIO
# ============================================
if [ -n "$DOMAIN" ] && [ "$DOMAIN" != "shotsy.app" ]; then
  log "Ajustando nginx.conf para domínio: $DOMAIN"
  sed -i "s/server_name shotsy.app www.shotsy.app;/server_name $DOMAIN www.$DOMAIN;/" nginx.conf
fi

# ============================================
# 6. SUBIR CONTAINERS
# ============================================
log "Subindo containers Docker..."

if [ "$USE_POSTGRES" = "true" ]; then
  log "Modo: Multi-user (PostgreSQL + Redis)"
  docker-compose --profile multiuser up -d --build
else
  log "Modo: Single-user (SQLite local)"
  docker-compose up -d --build
fi

# ============================================
# 7. AGUARDAR HEALTH CHECK
# ============================================
log "Aguardando aplicação ficar saudável..."
sleep 10

for i in {1..30}; do
  if curl -sf http://localhost/api/health > /dev/null; then
    log "✅ Aplicação saudável!"
    break
  fi
  echo -n "."
  sleep 2
done

# ============================================
# 8. CONFIGURAR FIREWALL
# ============================================
log "Configurando firewall..."
ufw allow 22/tcp    # SSH
ufw allow 80/tcp    # HTTP
ufw allow 443/tcp   # HTTPS
ufw --force enable

# ============================================
# 9. SSL COM LET'S ENCRYPT (se domínio configurado)
# ============================================
if [ -n "$DOMAIN" ] && [ "$DOMAIN" != "shotsy.app" ]; then
  log "Configurando SSL para $DOMAIN..."
  
  # Parar nginx temporariamente
  docker-compose stop shotsy
  
  # Obter certificado
  certbot certonly --standalone -d $DOMAIN -d www.$DOMAIN --non-interactive --agree-tos --email admin@$DOMAIN
  
  # Copiar certificados para onde o nginx do container acessa
  mkdir -p /etc/letsencrypt/live/$DOMAIN
  cp /etc/letsencrypt/live/$DOMAIN/fullchain.pem /etc/letsencrypt/live/$DOMAIN/privkey.pem /root/shotsy-clone/ssl/ 2>/dev/null || true
  
  # Reiniciar com SSL
  docker-compose up -d
  
  log "✅ SSL configurado! Renovação automática via certbot timer."
else
  warn "Domínio não configurado - usando HTTP apenas. Configure DOMAIN no script para SSL."
fi

# ============================================
# 10. MOSTRAR RESUMO
# ============================================
echo ""
echo "============================================"
echo -e "${GREEN}✅ DEPLOY CONCLUÍDO!${NC}"
echo "============================================"
echo ""
echo "📱 App Paciente:     http://${DOMAIN:-$(curl -s ifconfig.me)}"
echo "🛡️ Admin Dashboard:  http://${DOMAIN:-$(curl -s ifconfig.me)}/admin"
echo "🔑 Senha Admin:      $ADMIN_PASSWORD"
echo "🏥 Health Check:     http://${DOMAIN:-$(curl -s ifconfig.me)}/api/health"
echo ""
echo "📋 Comandos úteis:"
echo "  Ver logs:          docker-compose logs -f shotsy"
echo "  Reiniciar:         docker-compose restart"
echo "  Parar:             docker-compose down"
echo "  Atualizar:         cd /root/shotsy-clone && git pull && docker-compose up -d --build"
echo ""
if [ "$USE_POSTGRES" = "true" ]; then
  echo "🗄️ PostgreSQL:       docker-compose exec postgres psql -U shotsy -d shotsy"
  echo "🔴 Redis:            docker-compose exec redis redis-cli"
fi
echo ""
echo -e "${YELLOW}⚠️  IMPORTANTE:${NC}"
echo "  1. Altere ADMIN_PASSWORD no .env se usar o padrão"
echo "  2. Guarde o JWT_SECRET: $JWT_SECRET"
if [ "$USE_POSTGRES" = "true" ]; then
  echo "  3. Guarde o POSTGRES_PASSWORD: $POSTGRES_PASSWORD"
fi
echo "  4. Configure DNS A record para $DOMAIN apontando para $(curl -s ifconfig.me)"
echo ""

# Salvar credenciais em arquivo seguro
cat > /root/shotsy-credentials.txt << EOF
Shotsy Clone - Credenciais de Deploy
====================================
Data: $(date)
Domínio: ${DOMAIN:-"IP direto"}
Admin URL: http://${DOMAIN:-$(curl -s ifconfig.me)}/admin
Admin Password: $ADMIN_PASSWORD
JWT Secret: $JWT_SECRET
EOF

if [ "$USE_POSTGRES" = "true" ]; then
  cat >> /root/shotsy-credentials.txt << EOF
Postgres Password: $POSTGRES_PASSWORD
Postgres URL: postgresql://shotsy:$POSTGRES_PASSWORD@postgres:5432/shotsy
EOF
fi

chmod 600 /root/shotsy-credentials.txt
log "Credenciais salvas em /root/shotsy-credentials.txt"