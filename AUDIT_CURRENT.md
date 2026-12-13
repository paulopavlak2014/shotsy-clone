# AUDIT_CURRENT — estado real do repositório

Data: 2026-12-13 · Versão analisada: **1.2.2** (master `bf57e4a`)
Método: leitura do código, execução de typecheck/testes/build, inspeção do APK e verificação
em produção (`http://179.188.57.50:8081`). Nada abaixo é baseado no README.

## Veredito curto

**Não, o roteiro completo não foi executado.** O app está estável, seguro dentro do modelo
**local-first** e publicado (web + APK). As fases de multiusuário/PostgreSQL, redesenho de
todas as telas, calendário/diário/compartilhamento e painel admin com contas **não existem**.

| Fase do roteiro | Status | Evidência |
| --- | --- | --- |
| 1. Auditoria | ✅ feita | `AUDIT_REPORT.md`, este arquivo |
| 2. Banco | 🟡 parcial | SQLite local íntegro; PostgreSQL **não conectado** |
| 3. Segurança | 🟡 parcial | API endurecida; TLS/2FA/permissões pendentes |
| 4. Visual | 🟡 parcial | sidebar + dashboard + modais; demais telas não redesenhadas |
| 5. Funcionalidades | 🟡 parcial | dashboard/relatórios/backup; calendário, diário, sync ausentes |
| 6. Admin | 🟡 parcial | login/sessão/auditoria reais; contas/analytics inexistentes |
| 7. Performance | 🟡 parcial | índices e cache; sem profiling/paginação ampla |
| 8. Testes | 🟡 parcial | 24 testes verdes; lint não configurado; sem E2E |
| 9. Entrega | ✅ docs | `AUDIT_CURRENT.md`, `FIXES_APPLIED.md`, `TEST_RESULTS.md`, `CHANGELOG.md` |

## 1) Isolamento multiusuário e dono dos registros — **NÃO IMPLEMENTADO**

- Não existe tabela `users` em `src/db/schema.ts`.
- Tabelas pessoais (`user_medications`, `injections`, `side_effects`, `weight_entries`,
  `settings`, `reminders`, `exports`) **não têm `user_id`**.
- O servidor (`src/api/server.js`) não recebe dados de saúde: informa
  `available:false` em `/admin/api/users`, `/admin/api/stats`, `/admin/api/exports`.
- Consequência: “isolamento entre usuários no backend” é inaplicável hoje. Cada instalação
  tem seu próprio banco local.
- Gravidade: **Crítica para o objetivo multiusuário**, nula para o modelo local-first atual.
- Foi uma **decisão explícita (Opção A)**; o plano de migração está em `IMPLEMENTATION_PLAN.md`.

## 2) SQLite × PostgreSQL × Drizzle — **só SQLite**

- App: `expo-sqlite/next` (Android) e `sql.js` (web) com Drizzle (`src/db/index.ts`,
  `src/db/index.web.ts`). O `sql.js` agora é servido pelo app (`public/sqljs`), sem CDN.
- Servidor: **`better-sqlite3` puro** (`src/api/server.js`), sem Drizzle e sem PostgreSQL.
- `docker-compose.yml` **não tem** serviço Postgres; `DATABASE_URL` aceita apenas `file:`.
- Gravidade: **Alta** se a expectativa é nuvem; nenhuma para o modo atual.

## 3) Modo multiusuário real — **não existe**

- `MULTI_USER=true` só muda textos (`LOCAL_ONLY` em `server.js`) e o campo `mode`.
- Não há cadastro, login de usuário, sincronização, conflitos ou migração de dados.
- Gravidade: **Crítica para o roteiro**; documentado como pendente.

## 4) Docker / configurações inseguras

Corrigido nesta série:
- Healthcheck real em `/api/health`; entrypoint reinicia o container se a API cair.
- `ADMIN_PASSWORD` obrigatória; `JWT_SECRET` inútil removido; Postgres/Redis sem uso removidos.
- `security_opt: no-new-privileges`; API na 3000 não é publicada; só a 8081.
- Nginx com CSP, `nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`,
  `server_tokens off`, MIME `application/wasm`.

Pendente:
- Container roda como **root** (nginx na 80). Gravidade: média.
- **Sem TLS** no host (cookie `Secure` só funciona em HTTPS). Gravidade: alta em produção
  pública; sem domínio não há Let's Encrypt.
- CSP usa `'unsafe-inline'` por causa do bootstrap do Expo. Gravidade: baixa/média.

## 5) Persistência e integridade

- SQLite local com `PRAGMA foreign_keys = ON`, índices por data/status, timestamps em ms e
  migrações aditivas (`src/db/migrations.ts`). Exclusão de tratamento em cascata no código.
- Sessões do admin: token apenas como SHA-256, expiração, revogação, auditoria.
- Backup: JSON completo/CSV pelo app; backup do volume do servidor documentado em `DEPLOY.md`.
- **Restauração do volume do servidor não foi testada** (procedimento documentado).
- Gravidade: baixa (local), média (servidor).

## 6) Cobertura de testes

- **14** testes de contrato/segurança da API (`src/api/tests/api.test.js`).
- **10** testes de dose/datas (`tests/unit/*.test.ts`).
- CI executa `pnpm test` antes do APK — **verde** na v1.2.2.
- **Não há** testes de UI/E2E, de navegação ou de responsividade; `pnpm lint` **não está
  configurado** (sem ESLint/dependências).
- Gravidade: média.

## 7) Dependências Expo/React Native

- Expo 50.0.21, RN 0.73.6, React 18.2, expo-router 3.4.10.
- `@react-navigation/native` declarado explicitamente (o build Docker falhava sem isso).
- `expo-sqlite/next` é experimental no SDK 50 — funciona no APK (testado), mas é um risco
  conhecido de atualização.
- `expo-doctor` **não foi executado** nesta rodada (limitação de rede/CLI no Node 26).
- Gravidade: média (manutenção futura).

## 8) Navegação e renderização

Corrigido: rota `(tabs)`, links diretos (planejador), modais centralizados, barra de rolagem,
`ErrorBoundary` + handler global, JSON inválido sem derrubar a tela, sidebar desktop.
Pendente: sem testes automatizados de navegação; telas de admin são web-only.
Gravidade: baixa.

## 9) Botões, formulários e modais

- Removidos botões/simulações fictícias (analytics, exports, settings admin, ações de usuário,
  biometria, backup automático, antecedência e lembretes sem envio).
- Modais com corpo rolável; datas com máscara/validação; horário com lista de opções.
- Pendente: textos de ajuda em todos os formulários; validação de e-mail (não há e-mail).
- Gravidade: baixa.

## 10) Tratamento de erros

- App: `ErrorBoundary`, handler global, erros de DB amigáveis, erros de exportação.
- API: 400/413/404/500 em JSON, sem vazar stack, `X-Request-Id`, auditoria.
- Pendente: monitoramento (Sentry ou similar) e alerta de falhas; logs apenas no container.
- Gravidade: média para operação.

## Funcionalidades pedidas que **não existem**

- Contas, login de usuário, sincronização, multiusuário.
- Calendário pessoal, diário, compartilhamento controlado.
- Painel admin com gestão de contas/permissões/analytics agregado (não há dados no servidor).
- 2FA, IP allowlist, criptografia de dados em repouso no servidor.
- Redesenho completo de todas as telas (só sidebar + dashboard + ajustes/modais foram tocados).

## O que está pronto para uso hoje

- App local-first (web + Android) com medicamentos, agenda, doses, efeitos, peso,
  relatórios PDF/CSV, backup/restauração, temas e lembretes de injeção reais.
- API com sessão de admin segura, CSRF, CORS restrito, rate limit, auditoria e testes.
- Deploy Docker reprodutível e APK assinado pelo CI.
