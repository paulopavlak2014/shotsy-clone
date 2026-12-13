# FIXES_APPLIED — correções realizadas

Escopo: 1.0.7 → 1.2.2 (o que está de fato no repositório e em produção).
Formato: problema · causa · arquivo · solução · teste · resultado.

## Segurança / API

| Problema | Causa | Arquivo | Solução | Teste | Resultado |
| --- | --- | --- | --- | --- | --- |
| Token de sessão em texto puro | coluna `token` guardava o valor | `src/api/server.js` | hash SHA-256 + expiração/revogação | `api.test.js` “sessão guarda hash” | ✅ |
| CORS aceitava qualquer origem | callback `true` sem lista | `server.js` | same-origin por padrão (ou allowlist) | “CORS bloqueia origem estrangeira” | ✅ |
| Sem CSRF em escrita com cookie | cookie enviado automático | `server.js` | exige `x-requested-with` | “logout exige CSRF” | ✅ |
| Cookie `Secure` em HTTP | `NODE_ENV=production` | `server.js` | `Secure` só em HTTPS | login em produção | ✅ |
| Login sem limite dedicado | só rate limit global | `server.js` | 10 tentativas/15 min | testes com limite alto | ✅ |
| Sem auditoria | tabela inexistente | `server.js` | `admin_audit_log` + tela | “login falha fica na auditoria” | ✅ |
| Login por link era código morto | servidor só aceitava senha | `server.js` | token de uso único | “token funciona uma vez” | ✅ |
| Erros vazavam detalhes | `e.message` na resposta | `server.js` | mensagens genéricas + request id | “JSON inválido/404” | ✅ |
| Token no corpo para browser | resposta incluía token | `server.js` | só com `x-client: native` | “login web sem token” | ✅ |

## Interface / UX

| Problema | Causa | Arquivo | Solução | Teste | Resultado |
| --- | --- | --- | --- | --- | --- |
| Modais abriam no canto no desktop | faltava `alignItems` no overlay | `settings/injections/progress/injection[id]` | centralização nos 4 modais | navegador 1000px | ✅ |
| Horário era texto livre | `Input` sem validação | `ui/TimeField.tsx` | lista de horários válidos (web select, Android modal) | manual | ✅ |
| Categoria “2× ao dia” e intervalos escondidos | UI antiga | `settings`, `dose-planner`, `injections` | opções 5/7/10/14/15/30 e “dia da toma” | manual | ✅ |
| Tratamento diário virava semanal ao editar | `intervalDays ?? 7` | `settings.tsx` | “Semanal”/`null` segue a frequência | manual | ✅ |
| Agenda duplicava e não atualizava | sem invalidação + insert repetido | `useInjections.ts` | substitui pendentes + invalida queries | navegador | ✅ |
| Dose aplicada era descartada | mutation não recebia dose | `useInjections.ts`, telas | salva dose editada | navegador (3 mg) | ✅ |
| Injeções atrasadas sumiam | filtro `scheduledAt >= now` | `useInjections.ts` | inclui pendentes + selo “Atrasada” | navegador | ✅ |
| JSON inválido derrubava a tela (app fechava) | `JSON.parse` no render | `dose-planner.tsx` | `parseJson` tolerante + `ErrorBoundary` | reproduzido e corrigido | ✅ |
| Badge esticado/claro no tema escuro | cor fixa + sem `alignSelf` | `ui/Badge.tsx` | variantes por tema + `alignSelf` | medição 0 superfícies claras | ✅ |
| Barra de rolagem estranha no desktop | estilo nativo | `theme/index.tsx` | barras escondidas em mouse, finas em toque | produção | ✅ |
| Catálogo/página gigantes | lista completa sempre | `settings.tsx` | recolhido + busca; busca no tratamento | produção (`tirzec`) | ✅ |
| “Antecedência” e lembretes fictícios | não agendavam nada | `settings.tsx`, `defaults.ts` | removidos; só lembrete de injeção | manual | ✅ |

## Web / infra

| Problema | Causa | Arquivo | Solução | Teste | Resultado |
| --- | --- | --- | --- | --- | --- |
| App ficou sem banco após CSP | `sql.js` vinha de CDN | `src/db/index.web.ts`, `public/sqljs`, `nginx.conf` | vendorizado + `wasm-unsafe-eval` + MIME | produção: banco abre | ✅ |
| Healthcheck não testava a API | usava `/health` estático | `Dockerfile`, `docker-compose.yml` | `/api/health` | deploy | ✅ |
| API morta deixava 502 | nginx em foreground | `docker-entrypoint.sh` | supervisão + exit | deploy | ✅ |
| Build da API não reprodutível | sem lockfile | `src/api/package-lock.json` | `npm ci` | build Docker | ✅ |
| `@react-navigation/native` não resolvia | dependência transitiva | `package.json` | declarada | build Docker | ✅ |

## Testes

- Adicionados 14 testes de API e 10 de regras; CI roda `pnpm test` antes do APK.
- **ESLint configurado** (`pnpm lint`, 0 problemas) e incluído no CI.
- Pendente: testes de UI/E2E.

## Visual (1.2.3)

- Injeções: resumo (próximas/realizadas/aderência) e destaque de dose atrasada.
- Efeitos: filtros Todos/Ativos/Resolvidos e “Mostrar mais” funcional.
- Pendente: Progresso, Planejador e Rotação.

## O que **não** foi corrigido (por decisão ou escopo)

- Multiusuário/PostgreSQL/sincronização (Opção A; plano em `IMPLEMENTATION_PLAN.md`).
- Redesenho de todas as telas, calendário, diário, compartilhamento.
- TLS, 2FA, container non-root, monitoramento de erros.
- Lint: projeto não tem ESLint configurado.
