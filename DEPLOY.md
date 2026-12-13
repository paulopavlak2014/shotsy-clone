# Deploy na VPS

Documento curto e operacional. Complementa o README.

## Topologia real (verificada em 13/12/2026)

| Item | Valor |
| --- | --- |
| Host | `179.188.57.50` (Ubuntu 24.04) |
| App no ar | `http://179.188.57.50:8081` |
| Como roda | Docker Compose → container `shotsy-app` (nginx + Node API) |
| Diretório do projeto | `/root/shotsy-clone` |
| Volume de dados | `shotsy-clone_shotsy-data` → `/data` (SQLite da API) |
| Nginx do host | porta 80, serve outro projeto (`fitlife-admin`); não interfere no 8081 |

> Já existiu um diretório `/root/shotsy-clone-v2` com outro repositório
> (`shotsy-clone-v2`). Ele **não** é mais usado por este deploy, mas ficou
> intacto para rollback.

## Deploy (na VPS, como root)

```bash
cd /root/shotsy-clone
git fetch origin && git reset --hard origin/master
docker compose build shotsy
docker compose up -d shotsy
docker compose ps
curl -s localhost:8081/health          # -> healthy
curl -s localhost:8081/api/health      # -> {"status":"healthy",...}
```

Primeira vez apenas: crie o `.env` (nunca versione):

```bash
cat > /root/shotsy-clone/.env <<'EOF'
NODE_ENV=production
ADMIN_PASSWORD=troque-por-uma-senha-forte-de-24+
JWT_SECRET=gere-com-openssl-rand-hex-32
DATABASE_URL=file:/data/shotsy.db
MULTI_USER=false
ALLOWED_ORIGINS=
EOF
chmod 600 .env
```

O compose **recusa subir** sem `ADMIN_PASSWORD` e `JWT_SECRET` (sem defaults fracos).

## Verificação pós-deploy

```bash
# 1. container saudável
docker ps --filter name=shotsy-app

# 2. API responde
curl -s localhost:8081/api/health

# 3. a página é a versão nova (o hash do bundle muda a cada build)
curl -s localhost:8081/ | grep -o 'entry-[a-f0-9]*\.js'

# 4. catálogo carregado (10 medicamentos) — checar no navegador
```

## Rollback

A imagem anterior continua no servidor. Para voltar ao estado anterior:

```bash
cd /root/shotsy-clone && docker compose down
cd /root/shotsy-clone-v2 && docker compose up -d
```

## Diagnóstico rápido

```bash
docker logs shotsy-app --tail 50
ss -ltnp | grep -E ':8081|:80 '
docker compose config | head -40
```

## Segurança (pendências conhecidas)

- A senha antiga do root esteve exposta em scripts versionados. **Troque-a.**
- Prefira autenticação por chave SSH; desative `PasswordAuthentication` em
  `/etc/ssh/sshd_config` depois de validar o acesso por chave.
- Defina `ALLOWED_ORIGINS` (ex.: `http://179.188.57.50:8081`) para fechar o CORS.
