# 💉 Shotsy

Acompanhamento de terapia GLP-1 (Ozempic, Wegovy, Mounjaro, Zepbound e equivalentes) para
web e Android, com arquitetura **local-first**: os dados de saúde ficam no dispositivo do
usuário, não em um servidor.

> Este README foi reescrito na auditoria de 2026-12. A versão anterior descrevia recursos
> que não existiam (NativeWind, Zustand, Victory, biometria, PostgreSQL multiusuário).
> O que está listado abaixo é verificável no código.

## O que o app faz

### App do paciente (web e Android)
- **Início**: próxima injeção, resumo por período (7/30/90 dias), cards grandes de peso/perda/
  próxima dose, investimento, registro rápido, medidas (humor/peso), tendência, local sugerido
  de aplicação e atividades recentes.
- **Navegação**: sidebar no desktop (≥960 px) e abas inferiores no mobile.
- **Injeções**: registrar aplicação (dose real, local, observações), pular, histórico e
  agendamento com intervalo configurável (5, 7, 10, 14, 15 ou 30 dias).
- **Efeitos colaterais**: registro por severidade, duração e resolução.
- **Progresso**: peso, IMC, composição corporal, gráfico, curva **estimada** de nível do
  medicamento (30/90 dias, quando a meia-vida está cadastrada) e relatórios PDF/CSV.
- **Diário**: registro por dia (apetite, ruído alimentar, energia, humor, água, proteína e
  observações) com histórico em calendário.
- **Pressão e glicemia** (opcional): pressão arterial e glicemia quando quiser medir, com
  mg/dL ou mmol/L, histórico e última medida no Início. Permite cadastrar **remédios de uso
  diário** (pressão, glicemia ou outros) com um ou mais horários; no celular o app agenda
  **lembretes locais diários** (como o da injeção) e no Início destaca pressão/glicemia
  acima da faixa pessoal configurada em Ajustes (sem diagnóstico). As faixas já vêm
  ativadas com valores informativos do Ministério da Saúde (pressão até 140/90 mmHg;
  glicemia 70–180 mg/dL; normal ≤120/80 e jejum <100 citados na própria tela) e podem
  ser editadas; os alertas do Início podem ser dispensados e voltam com nova medição.
- **Históricos profissionais**: listas longas (vitais, peso, medidas, composição, fotos,
  injeções, efeitos resolvidos e lotes arquivados) são agrupadas por mês, com filtros,
  contagem e paginação progressiva ("Mostrar mais"/"Recolher") em vez de uma lista infinita.
- **Lembretes do dia (Ajustes)**: notificações locais opcionais para beber água, medir
  pressão, medir glicemia (cada um com 1 a 3 horários por dia), estoque acabando/validade
  com limite de doses configurável (1 a 30; padrão 2) e lembretes semanais de pesagem e
  medidas (agendados no celular; no navegador não disparam).
- **Insights**: correlações descritivas entre dose, efeitos, peso e diário, com a base de
  cálculo e sem linguagem de causa.
- **Estoque e custo**: doses restantes, validade, preço, desconto automático na aplicação,
  avisos de reposição e custo por dose.
- **Meta de peso**: alvo, data, progresso e previsão pela tendência, com linha no gráfico.
- **Relatório de consulta**: PDF de uma página com resumo, peso, aplicações, efeitos e diário.
- **Segurança local**: bloqueio por PIN/biometria e backup criptografado por senha, com
  importação que valida versão e integridade antes de aplicar.
- **Planejador de doses**: titulação por semana/dia, **manter a dose** (sem subir), prévia e
  geração da agenda.
- **Dose por aplicação**: editar a dose de uma injeção pendente sem alterar o tratamento todo.
- **Rotação de locais**: mapa corporal, estatísticas e sugestão de próximo local.
- **Ajustes**: catálogo de medicamentos (10 terapias com fonte de bula), tratamentos,
  tema claro/escuro, lembretes, backup/importação e reset.
- **Interface**: ícones vetoriais (sem emojis na UI), tokens de cor, tipografia, espaçamento
  e raio; cartões, modais e barra de navegação padronizados.

### Alimentação (novo)
- **Alimentação** (`/food`): refeições (café da manhã, almoço, lanche, jantar, outros), busca rápida,
  favoritos e recentes, porções em gramas ou caseiras, alimentos personalizados, refeições
  salvas (combos) e atalho “só proteína”. O total de proteína do dia sincroniza com o Diário
  (override manual preservado). Gráfico semanal de proteína com meta e média de 7 dias.
- **Dados nutricionais:** TACO 4ª edição (NEPA/UNICAMP, 2011), reprodução permitida com citação.
  Importação versionada em `scripts/import-taco/` (veja o README da pasta) gerando `src/data/taco.json`.

### Medidas, composição e fotos (novo)
- **Medidas** (`/measurements`): cintura, quadril, abdômen, tórax, braço, coxa e pescoço (quais acompanhar é configurável),
  unidade cm ou polegadas, relações cintura/quadril e cintura/altura como números neutros.
- **Composição corporal** na mesma data/hora do peso (bioimpedância) com aparelho/fonte, aviso de variação
  entre aparelhos, gráfico peso × massa magra × massa gorda e comparativo “Do que mudou” só no mesmo aparelho.
- **Fotos de progresso** locais (JPEG recompresso sem EXIF/GPS): Android guarda o arquivo no armazenamento do app e só o
  caminho/miniatura no SQLite; web usa canvas e guarda a imagem comprimida em coluna separada. Backup pergunta se inclui fotos (padrão: não).
- **Fases do tratamento**: titulação, manutenção, redução e encerrado/pós-tratamento (definidas pelo usuário, com histórico).
  Planejador livre em manutenção/redução, acompanhamento pós-tratamento, lotes arquiváveis e adesão por fase.

### Painel administrativo (web, `/admin`)
- Login por senha, sessão com expiração e **logout**.
- **Segurança**: tempo de sessão, sessões ativas (IP/User-Agent), encerrar outras sessões,
  limpar expiradas e **auditoria** (login, falhas, logout, mudanças).
- **Dashboard**: saúde da API, tempo no ar, memória e tamanho do banco (dados reais).
- **Usuários/Analytics/Exportações**: declaram indisponibilidade no modo local-first.
  Não há métricas inventadas nem downloads simulados.

## Arquitetura real

```
app/                Expo Router (telas)
src/db/             SQLite local (expo-sqlite no Android, sql.js na web) + Drizzle
src/hooks/          React Query sobre o banco local
src/components/ui/  Design system (Button, Card, Input, Badge, Dialog, DateField, TimeField...)
src/services/       Notificações locais
src/api/            API Node/Express: health, login admin, sessões e auditoria
src/api/tests/      Testes de contrato e segurança da API
tests/unit/         Testes das regras de dose e formatação
nginx.conf          SPA + proxy da API + headers de segurança
```

- **Dados de saúde**: nunca saem do dispositivo. Não há cadastro de usuário nem sincronização.
- **Servidor**: guarda apenas sessões/auditoria do admin em SQLite (`/data/shotsy.db`).
- **Multiusuário**: não implementado. Requer contas, sincronização e migração de dados —
  ver `IMPLEMENTATION_PLAN.md` (decisão pendente, com riscos).

## Stack

| Camada | Tecnologia |
| --- | --- |
| App | Expo 50 / React Native 0.73 / Expo Router 3 / TypeScript |
| Estado | TanStack Query v5 |
| Banco local | expo-sqlite (Android) e sql.js (web) com Drizzle ORM |
| API | Node 20 + Express + better-sqlite3 |
| Deploy | Docker multi-stage (nginx + Node) e Docker Compose |
| APK | GitHub Actions (prebuild + Gradle), artefato e Release |

## Rodar localmente

```bash
pnpm install
pnpm dev            # Expo (web/Android)
pnpm typecheck      # TypeScript
pnpm lint           # ESLint (0 problemas)
pnpm test           # testes da API + regras
```

Requisitos: Node 20+ (o Expo CLI deste projeto quebra no Node 26; use 20/22),
pnpm. Para a API: `ADMIN_PASSWORD` definida.

API isolada:

```bash
cd src/api && npm install
ADMIN_PASSWORD='senha-de-teste-123' node server.js
```

## Testes

```bash
pnpm test           # node --test + tsx --test
pnpm test:api       # 14 testes de contrato/segurança
pnpm test:unit      # 10 testes de dose/datas
```

Cobrem: login (certo/errado/limitado), hash de token no banco, expiração de sessão,
CSRF no logout, CORS, token de uso único, revogação de sessões, validação de settings,
JSON inválido, 404 e cálculo de titulação/datas.

## Segurança

- Senha do admin com **scrypt** e comparação em tempo constante.
- Token de sessão aleatório de 32 bytes, persistido apenas como **SHA-256**.
- Sessão expira (padrão 12 h), pode ser revogada e é auditada.
- **CSRF**: cookie só é aceito em escrita com o cabeçalho `x-requested-with: shotsy-admin`.
- **CORS**: sem `ALLOWED_ORIGINS`, apenas a própria origem.
- Rate limit global e específico no login; helmet; erros sem detalhes internos.
- Nginx: CSP, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`.
- Segredos apenas por variáveis de ambiente (`.env` fora do versionamento).

## Privacidade (LGPD)

- Dados de saúde ficam no dispositivo; o usuário exporta e apaga quando quiser
  (Ajustes → Backup / Resetar).
- O servidor não recebe dados pessoais nem identificadores de usuário.
- A política de privacidade completa e o fluxo de exclusão de conta entram junto com a
  eventual arquitetura multiusuário (ver plano).

## Documentação

- [`AUDIT_REPORT.md`](./AUDIT_REPORT.md) — achados, gravidade e correções.
- [`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md) — fases e decisão de arquitetura.
- [`CHANGELOG.md`](./CHANGELOG.md) — mudanças por versão.
- [`DEPLOY.md`](./DEPLOY.md) — deploy, backup, rollback e operação.

## Limitações conhecidas

- Sem contas/multiusuário, sem sincronização entre dispositivos.
- Painel admin é web-only (o app nativo não tem login administrativo).
- Analytics/exportações administrativas não existem por falta de dados no servidor.
- APK do CI usa keystore efêmero: configure os secrets de assinatura para atualizar
  por cima sem desinstalar.
