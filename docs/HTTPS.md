# HTTPS + autenticação básica (Caddy) — preparado, ainda não aplicado

O Shotsy hoje é servido em HTTP (`http://IP:8081`). Service worker, PWA instalável,
notificações push e WebAuthn exigem **HTTPS com certificado confiável**. Este documento
descreve o passo a passo com **Caddy** (certificado automático via Let's Encrypt).
O `Caddyfile` na raiz está pronto e lê tudo de variáveis de ambiente.

## Pré-requisitos

- Domínio (ou subdomínio) com registro **A/AAAA** apontando para o IP do servidor.
- Portas **80** e **443** abertas no firewall (o Caddy precisa da 80 para o desafio HTTP-01).
- Caddy instalado no host (ou container oficial `caddy:2-alpine` com rede host).

## 1. Escolher o método

| Método | Quando usar |
|---|---|
| **Domínio + Caddy** | Mais simples e recomendado; certificado Let's Encrypt automático. |
| **Cloudflare Tunnel** | Sem abrir portas; o TLS termina na Cloudflare (use o Access para autenticação). |
| **Tailscale** | Acesso privado só para seus dispositivos; `tailscale cert` gera o certificado. |

O restante deste guia cobre o primeiro método.

## 2. Gerar o hash da senha (nunca guarde a senha em texto)

```bash
caddy hash-password --plaintext 'SUA-SENHA-FORTE'
# saída: $2a$14$... (hash bcrypt)
```

## 3. Criar o `.env` fora do repositório

O `.env` já está no `.gitignore`. Guarde o arquivo, por exemplo, em `/root/.env.shotsy`
com permissão `600`:

```dotenv
SHOTSY_DOMAIN=shotsy.seudominio.com
SHOTSY_BASIC_AUTH_USER=admin
SHOTSY_BASIC_AUTH_HASH=$2a$14$cole_o_hash_gerado_acima
SHOTSY_UPSTREAM=127.0.0.1:8081
```

> Observação: em arquivos `.env`, envolva o hash em aspas simples se ele contiver `$`
> para evitar expansão de variáveis pelo shell: `SHOTSY_BASIC_AUTH_HASH='$2a$14$...'`.

## 4. Subir o Caddy

```bash
caddy run --config /root/shotsy-clone/Caddyfile --envfile /root/.env.shotsy
```

Ou como serviço systemd:

```ini
[Unit]
Description=Caddy (Shotsy)
After=network.target

[Service]
ExecStart=/usr/bin/caddy run --config /root/shotsy-clone/Caddyfile --envfile /root/.env.shotsy
Restart=always

[Install]
WantedBy=multi-user.target
```

O Caddy obtém o certificado automaticamente, redireciona HTTP → HTTPS e encaminha
para o nginx do Shotsy em `SHOTSY_UPSTREAM`. A autenticação básica protege todas as rotas,
inclusive `/admin`.

## 5. Verificar

```bash
curl -I https://shotsy.seudominio.com/            # 401 sem credenciais
curl -I -u admin:'SUA-SENHA-FORTE' https://shotsy.seudominio.com/  # 200
curl -s https://shotsy.seudominio.com/api/health   # {"status":"healthy",...}
```

## 6. Depois do HTTPS (próximas fases)

- Registrar o **PWA** (`manifest.webmanifest` + service worker) — só funciona em contexto seguro.
- Notificações locais/push para injeção, água e pesagem (configuráveis em Ajustes).
- WebAuthn (biometria) na versão web, se desejado.

## Ainda não implementado de propósito

- Nada no `docker-compose.yml` foi alterado: o Caddy entra como camada opcional na frente do
  container atual, sem downtime.
- A sincronização entre dispositivos (E2E) está fora do escopo por enquanto.
