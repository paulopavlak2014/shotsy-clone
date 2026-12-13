# TEST_RESULTS — execuções reais

Data: 2026-12-13 · Versão: 1.2.2 · Ambiente local: Windows, Node **26** (dev) e Node **20**
(para a API, por causa da ABI do `better-sqlite3`). CI: Ubuntu, Node 22.

## Local

| Comando | Resultado | Observação |
| --- | --- | --- |
| `tsc --noEmit` | ✅ 0 erros | via `node node_modules/typescript/bin/tsc` |
| API: `node@20 --test src/api/tests/api.test.js` | ✅ **14/14** | SQLite real; Node 26 não carrega a ABI compilada |
| Regras: `tsx --test tests/unit/*.test.ts` | ✅ **10/10** | dose, titulação, datas, formatação |
| `pnpm build:web` (direto) | ❌ falha | bug conhecido do Expo CLI com Node 26 (`node:ffi`) |
| `expo export --platform web` (wrapper) | ✅ exporta | usado no deploy |
| `expo export --platform android` | ✅ exporta | bundle Hermes |
| `pnpm lint` | ✅ **0 problemas** | ESLint 8 + `eslint-config-expo` + resolver de alias |
| `pnpm test` local | ⚠️ depende do Node | CI (Node 22) roda a suíte completa com sucesso |

> O `pnpm build:web` falhar no Node 26 é ambiente, não código: o Docker (Node 20) e o CI
> (Node 22) compilam normalmente. O wrapper local contorna o bug.

## CI (GitHub Actions)

Run da tag **v1.2.2**: ✅ **success**

- Verificar tipos: ✅
- **ESLint**: ✅
- Testes (API + regras): ✅
- Gerar APK (prebuild + Gradle release): ✅
- APK anexado à Release: `app-release.apk` (75,7 MB)

## Produção (web)

URL: `http://179.188.57.50:8081` · versão 1.2.2

| Verificação | Resultado |
| --- | --- |
| `/api/health` | `200` — `{status: healthy, version: 1.2.2, mode: local-first}` |
| `/api/metrics` sem sessão | `401` |
| CORS com origem estrangeira | `403` |
| CSP e `Permissions-Policy` | presentes |
| Login admin (script no servidor) | sem token no corpo; sessão criada |
| CSRF: logout sem cabeçalho | `403` |
| CSRF: logout com cabeçalho | `200`, sessão revogada (`/me` → 401) |
| Auditoria | `login_success` registrado |
| `sql.js` self-hosted | `application/wasm`, banco abre |
| Console do navegador | 0 erros |
| Catálogo recolhido + busca | “tirzec” filtra só o Tirzec |
| Intervalos 5/15 dias | chips presentes; dia da semana oculto |
| Sidebar desktop (≥960 px) | presente; abas inferiores ocultas |

## APK

- `v1.2.2` · `app-release.apk` · 75,7 MB · versionCode 14.
- Instalação: assinado com keystore do CI (atualização por cima exige mesmos secrets).

## Não testado (pendências explícitas)

- Testes de UI/E2E e de responsividade automatizados.
- `expo-doctor` (compatibilidade fina de dependências).
- Restauração do volume do servidor (procedimento documentado, não executado).
- Fluxos multiusuário/PostgreSQL — **não existem**.
- Notificações em dispositivo Android real (o agendamento é nativo; validado por código,
  não por teste instrumentado).

## Conclusão

O que existe está verificado e verde. O que falta está listado em `AUDIT_CURRENT.md` e
`IMPLEMENTATION_PLAN.md` — não foi declarado como concluído.
