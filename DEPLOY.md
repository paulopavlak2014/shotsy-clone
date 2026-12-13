# Deploy

Documento operacional. Complementa o README e o `AUDIT_REPORT.md`.

## Topologia

| Item | Valor |
| --- | --- |
| Como roda | Docker Compose → um container (`nginx` + API Node) |
| Porta pública | `8081` no host → `80` no container |
| Volume de dados | `shotsy-data` → `/data` (SQLite da API: sessões e auditoria) |
| Nginx do host | pode servir outro projeto; não interfere se a porta escolhida for livre |

> Os dados de saúde do usuário **não** passam pelo servidor: ficam no SQLite do
> dispositivo (web: localStorage/IndexedDB via sql.js; Android: expo-sqlite).

## Variáveis obrigatórias

Crie o `.env` (nunca versione) a partir do `.env.example`:

```bash
cd /caminho/shotsy-clone
umask 077
cat > .env <<'EOF'
NODE_ENV=production
ADMIN_PASSWORD=troque-por-uma-senha-forte-de-24+
SESSION_TTL_HOURS=12
DATABASE_URL=file:/data/shotsy.db
ALLOWED_ORIGINS=
EOF
chmod 600 .env
```

- `ADMIN_PASSWORD` é **obrigatória**: o container não sobe sem ela.
- `ALLOWED_ORIGINS` vazio = aceita somente a própria origem (recomendado).
- `SESSION_TTL_HOURS` define a validade da sessão do painel (1–168 h).

## Subir / atualizar

```bash
git fetch origin && git reset --hard origin/master
docker compose build shotsy
docker compose up -d shotsy
docker compose ps
curl -s localhost:8081/api/health     # {"status":"healthy",...}
```

O entrypoint espera a API responder antes de liberar o nginx. Se a API cair, o
container encerra e o `restart: unless-stopped` sobe novamente.

## Verificação pós-deploy

```bash
docker ps --filter name=shotsy-app
docker logs shotsy-app --tail 50
curl -s localhost:8081/api/health
curl -s -o /dev/null -w '%{http_code}\n' localhost:8081/           # 200
curl -s localhost:8081/api/metrics                                  # 401 (exige admin)
```

No navegador: `/#/` (app), `/#/admin` (login do painel). O painel mostra
sessões e auditoria em **Segurança**.

> A partir da 1.1.0 as sessões do admin antigas são invalidadas no upgrade
> (o token passou a ser guardado como hash). Faça login novamente.

## Backup e restauração

O único estado do servidor é o SQLite em `/data`:

```bash
# backup consistente (WAL)
docker compose exec shotsy sh -c 'sqlite3 /data/shotsy.db ".backup /data/backup.db"' || \
docker run --rm -v shotsy-data:/data -v "$PWD":/backup alpine \
  tar czf /backup/shotsy-data-$(date +%F).tgz -C /data .
```

Para restaurar, pare o container, substitua o volume e suba de novo. Os dados
do app continuam no dispositivo do usuário e não dependem desse volume.

## Rollback

```bash
git log --oneline -5
git reset --hard <commit-anterior>
docker compose build shotsy && docker compose up -d shotsy
```

## Segurança operacional

- Use **HTTPS** na frente (Nginx do host ou Caddy). Sem TLS, a sessão funciona,
  mas o cookie não vai como `Secure`.
- Prefira **chave SSH** e desative `PasswordAuthentication`.
- Troque a senha do admin periodicamente (`openssl rand -base64 24`) e reinicie
  o container; as sessões antigas continuam válidas até expirar — use
  “Encerrar outras sessões” no painel.
- Não publique portas 3000/5432: o compose só expõe a 8081.
- A auditoria registra login, logout, revogação de sessões e mudanças de
  configuração, com IP e User-Agent, por 180 dias.
