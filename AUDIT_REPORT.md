# Auditoria técnica — Shotsy

Data: 2026-12-13
Escopo: repositório `shotsy-clone` (web, Android, API Node, Docker, docs).
Método: leitura do código, execução de build/typecheck/testes, testes manuais no navegador
(local e produção) e inspeção do APK publicado.

> Legenda de gravidade: **Crítica** (perda de dados/segurança grave), **Alta**, **Média**, **Baixa**.

---

## 1. Resumo executivo

O app do paciente é funcional e local-first: os dados ficam no dispositivo e as telas usam
dados reais. A auditoria encontrou problemas sérios **no painel administrativo e na API**,
além de documentação que descrevia um produto diferente do que existe.

| Área | Estado antes | Ação nesta rodada |
| --- | --- | --- |
| App do paciente | Bom, com bugs pontuais | Correções anteriores (1.0.8–1.0.10) |
| API | Sessões em texto puro, CORS permissivo, sem auditoria | Reescrita (1.1.0) |
| Painel admin | 3 de 5 telas fictícias (dados aleatórios, salvamento simulado) | Substituídas por telas reais ou aviso honesto |
| Multiusuário | Não existe | **Não implementado** — decisão pendente (ver plano) |
| Testes | Nenhum | 24 testes (14 API + 10 regras) |
| Docs | Descrevia recursos inexistentes | README/DEPLOY reescritos |

---

## 2. Backend e segurança

### 2.1 Sessão do admin guardada em texto puro — **Crítica**
`src/api/server.js` gravava o token da sessão direto em `admin_sessions.token`. Quem lesse o
banco (backup, volume, SQL injection) virava admin.

**Corrigido:** token de 32 bytes só existe no cliente; o banco guarda `SHA-256`. O upgrade
invalida sessões antigas (comportamento documentado).

### 2.2 CORS aceitava qualquer origem com credenciais — **Alta**
Sem `ALLOWED_ORIGINS`, o callback retornava `callback(null, true)` para qualquer `Origin`,
com `credentials: true`. Um site malicioso podia ler respostas do admin autenticado.

**Corrigido:** sem lista, somente a própria origem (`Origin` == `Host`). Origens estrangeiras
recebem 403 (testado em `api.test.js`).

### 2.3 Sem proteção CSRF nas rotas com cookie — **Alta**
O cookie `httpOnly` é enviado automaticamente; não havia token nem cabeçalho anti-CSRF.

**Corrigido:** métodos de escrita com autenticação por cookie exigem
`x-requested-with: shotsy-admin`. Sem o cabeçalho: 403. Testado.

### 2.4 Cookie `Secure` em produção sobre HTTP — **Alta**
`secure: NODE_ENV === 'production'` fazia o navegador **descartar** o cookie quando o app
roda em HTTP (como na VPS). O login do painel não “colava”.

**Corrigido:** `Secure` apenas quando a requisição é HTTPS (`req.secure` ou
`x-forwarded-proto: https`).

### 2.5 Sem auditoria de ações administrativas — **Alta**
Não havia registro de login, falha de senha, logout, revogação ou mudanças.

**Corrigido:** tabela `admin_audit_log` (IP, User-Agent, detalhe) + tela “Segurança”, com
retenção de 180 dias e limpeza manual.

### 2.6 Sessões sem revogação nem gestão — **Média**
Só existia expiração (24 h) e logout individual; nenhuma visão de sessões ativas.

**Corrigido:** listagem, expiração configurável (1–168 h), “encerrar outras sessões” e
“limpar expiradas”.

### 2.7 Login sem limite específico — **Média**
Havia rate limit global (20/min no admin), mas nenhum limite dedicado a tentativas de senha.

**Corrigido:** 10 tentativas/15 min por IP no `/admin/api/login`.

### 2.8 Erros vazavam detalhes internos — **Média**
Handlers respondiam `e.message` (caminho do banco, SQL). Sem handler de 404/JSON inválido.

**Corrigido:** erros genéricos (`Erro interno`), 400 para JSON inválido, 413 para corpo
grande, 404 JSON, `X-Request-Id` para correlação.

### 2.9 `/api/metrics` público expunha memória/uptime/tamanho do banco — **Baixa/Média**
**Corrigido:** exige sessão de admin. `/api/health` ficou mínimo (status/versão/modo).

### 2.10 Token devolvido no corpo para o navegador — **Média**
O login retornava o token no JSON; qualquer XSS no painel o capturaria.

**Corrigido:** o corpo só inclui token quando o cliente envia `x-client: native`.
O web usa apenas o cookie `httpOnly`.

### 2.11 Login por link (`?token=`) era código morto — **Média**
A tela enviava `{ token }`, mas o servidor só aceitava `{ password }`: o link nunca funcionava.

**Corrigido:** tabela `admin_login_tokens` com hash, validade e uso único (testado).

### 2.12 `JWT_SECRET` obrigatório e não usado — **Baixa**
O compose exigia uma variável que o código ignorava, criando falsa sensação de segurança.

**Corrigido:** removido do compose/exemplo; documentado que sessões são opacas.

---

## 3. Painel administrativo

### 3.1 Analytics com dados inventados — **Crítica (produto)**
`app/admin/analytics.tsx` gerava `Math.random()` e exibia como métricas.

**Corrigido:** tela explica a indisponibilidade no modo local-first; nenhum número fabricado.

### 3.2 Exportações simuladas — **Crítica (produto)**
`app/admin/exports.tsx` listava jobs fictícios e “baixava” com `setTimeout`.

**Corrigido:** tela aponta o backup real do app (Ajustes → Backup).

### 3.3 Configurações que não salvavam — **Crítica (produto)**
`app/admin/settings.tsx` “salvava” com `setTimeout(1000)` e tinha botões de “limpar banco” e
“reiniciar servidor” que só abriam alerta.

**Corrigido:** tela reescrita com dados reais: sessões, TTL de sessão, revogação, limpeza e
auditoria. Ações destrutivas fictícias foram removidas.

### 3.4 Sem logout no painel — **Alta**
Não havia botão de sair em nenhuma tela.

**Corrigido:** barra superior com “Sair” (POST + CSRF) e limpeza de sessão.

### 3.5 Ações de usuário fictícias — **Média**
Botões “Editar/Banir” só mostravam alerta (inalcançáveis porque a lista é vazia).
**Corrigido:** removidos; a lista permanece honesta (“sem cadastro no servidor”).

---

## 4. Banco de dados

### 4.1 Sessões/auditoria sem migração versionada — **Média**
Tabelas do admin eram criadas em `server.js`. **Corrigido:** migração idempotente no boot,
com detecção do schema antigo e invalidação segura.

### 4.2 Dados pessoais sem `user_id` — **Crítica para multiusuário**
Não existem usuários no servidor: as tabelas pessoais (`user_medications`, `injections`,
`side_effects`, `weight_entries`, `settings`, `reminders`, `exports`) vivem apenas no SQLite
local. **Não é possível** “isolar por usuário” no backend porque não há backend de dados.

**Não alterado nesta rodada** — exige mudança de arquitetura e migração de dados. Ver
`IMPLEMENTATION_PLAN.md` (opções A/B, riscos e fase segura).

### 4.3 Índices e integridade locais — **OK**
Chaves estrangeiras ligadas no Android (`PRAGMA foreign_keys = ON`), índices por data/status,
timestamps em milissegundos, migrações aditivas. Exclusão de tratamento em cascata manual.

### 4.4 Backup do servidor — **Média**
Não havia procedimento documentado. **Corrigido:** `DEPLOY.md` com backup do volume SQLite.

---

## 5. Frontend

| Achado | Gravidade | Situação |
| --- | --- | --- |
| Modais abriam no canto no desktop (`alignItems` ausente) | Média | Corrigido (1.0.9) |
| Horário era texto livre (aceitava “25:00”) | Média | `TimeField` com lista válida |
| JSON de titulação inválido derrubava a tela (app fechava no Android) | Crítica | `parseJson` + `ErrorBoundary` (1.0.9) |
| Barra de rolagem nativa feia no desktop | Baixa | Removida no desktop (1.0.10) |
| `sql.js` carregado de CDN externo (quebra offline e com CSP) | Alta | Vendorizado em `public/sqljs` (1.1.0) |
| Sem testes de UI/regras | Alta | 10 testes de regras; UI coberta manualmente |
| Acessibilidade parcial (botões de ícone sem rótulo) | Baixa | Rótulos adicionados nas telas principais |
| Sem paginação nas listas locais (histórico limitado a 50) | Baixa | Limite explícito na tela |

---

## 6. Infraestrutura e Docker

| Achado | Gravidade | Situação |
| --- | --- | --- |
| Healthcheck do Docker usava `/health` estático (não testava a API) | Alta | Agora `/api/health` |
| Se a API morria, o nginx continuava servindo 502 | Média | Entrypoint supervisiona e encerra o container |
| PostgreSQL/Redis declarados sem uso e com senha padrão | Média | Removidos do compose; plano prevê arquivo separado |
| API sem lockfile (`npm install` livre) | Média | `src/api/package-lock.json` + `npm ci` |
| Nginx sem CSP/Permissions-Policy | Média | Adicionados (CSP com `unsafe-inline` por causa do Expo) |
| Container roda como root | Baixa | Pendente (nginx na 80); documentado |
| Sem TLS no host | Alta (operação) | Documentado; recomendar Caddy/Nginx TLS |

---

## 7. Documentação

- README afirmava NativeWind, Zustand, Victory, biometria, PostgreSQL multiusuário e
  painel com dados reais — **nada disso existia**. Reescrito.
- `.env.example` pedia `JWT_SECRET` inútil e sugeria PostgreSQL inexistente. Corrigido.
- `DEPLOY.md` dizia que o compose exigia `JWT_SECRET` e omitia backup/CSRF/sessões. Reescrito.
- Faltavam `AUDIT_REPORT.md`, `IMPLEMENTATION_PLAN.md`, `CHANGELOG.md`. Criados.

---

## 8. Testes executados

| Suíte | Comando | Resultado |
| --- | --- | --- |
| API (14) | `node --test src/api/tests` (Node 20 + better-sqlite3 real) | **14/14 pass** |
| Regras (10) | `tsx --test tests/unit/*.test.ts` | **10/10 pass** |
| Tipos | `tsc --noEmit` | **0 erros** |
| Build web | `expo export --platform web` | **ok** |
| Build Android (bundle) | `expo export --platform android` | **ok** |
| Navegador | fluxos de tratamento, agenda, dose, backup, reset | **ok** |

> Os testes de API rodaram com Node 20 porque o `better-sqlite3` local foi compilado para a
> ABI do Node 20 (o ambiente de desenvolvimento usa Node 26, sem toolchain C++).

---

## 9. Pendências e riscos

1. **Multiusuário/contas/sincronização** — não implementado. É uma mudança de produto, não
   um ajuste: exige decisão, migração e política de privacidade. Ver plano.
2. **Redesign completo** — apenas correções de UX foram feitas; a reestruturação visual
   planejada (sidebar, dashboard ampliado, diário, calendário, compartilhamento) não foi
   iniciada nesta rodada.
3. **TLS no host** — necessário para cookies `Secure` e proteção do tráfego.
4. **Admin web-only** — o app nativo não tem login administrativo (por design atual).
5. **CSP com `unsafe-inline`** — necessário pelo bootstrap do Expo; pode ser endurecido com
   hashes no futuro.
6. **Histórico do git** — a senha antiga do root esteve exposta em scripts. Troque a senha e
   prefira chave SSH (documentado). O histórico não foi reescrito.
