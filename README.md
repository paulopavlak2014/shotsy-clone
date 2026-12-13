# 💉 Shotsy Clone

App completo de acompanhamento de terapia GLP-1 (Ozempic, Wegovy, Mounjaro, Zepbound) inspirado no [Shotsy](https://shotsyapp.com/pt-BR/), com painel administrativo, arquitetura local-first e deploy via Docker.

## ✨ Funcionalidades

### 📱 App do Paciente (Mobile + Web)
- **Dashboard**: Próxima injeção, peso atual, aderência, efeitos ativos
- **Injeções**: Histórico completo, registro de dose/local/hora, agendamento automático
- **Efeitos Colaterais**: Registro por severidade, duração automática, padrões
- **Progresso**: Peso, IMC, composição corporal, gráficos de tendência, export PDF
- **Planejador de Doses**: Titulação automática, agendamento semanal/diário
- **Rotação de Locais**: Mapa visual corporal, estatísticas por local, recomendações
- **Configurações**: Medicamentos, doses, lembretes push, backup, tema, biometria

### 🛡️ Painel Admin (Web-only `/admin`)
- **Dashboard**: Métricas de usuários, injeções, receita, retenção, health check
- **Usuários**: Lista paginada, busca, ações (editar, banir, exportar)
- **Analytics**: Funil, medicamentos, efeitos colaterais, retenção por coorte
- **Exportação**: JSON/CSV, histórico de exports com download
- **Configurações**: Geral, API, segurança (2FA, IP whitelist), notificações

## 🏗️ Stack Tecnológica

| Camada | Tecnologia |
|--------|------------|
| **Framework** | Expo 50 (React Native 0.73) + Expo Router v3 |
| **Linguagem** | TypeScript (strict mode) |
| **Estilização** | NativeWind (Tailwind CSS no RN) |
| **Estado** | Zustand (client) + TanStack Query v5 (server) |
| **Banco Local** | expo-sqlite + Drizzle ORM (type-safe) |
| **Banco Cloud** | PostgreSQL 16 (opcional, multi-user) |
| **API** | Express.js + Nginx reverse proxy |
| **Gráficos** | Victory Native |
| **Notificações** | expo-notifications |
| **PDF** | expo-print + expo-sharing |
| **Deploy** | Docker multi-stage + Docker Compose |
| **CI/CD** | GitHub Actions ready |

## 📁 Estrutura do Projeto

```
shotsy-clone/
├── app/                          # Expo Router pages
│   ├── (tabs)/                   # 5 tabs principais
│   │   ├── index.tsx             # Dashboard
│   │   ├── injections.tsx        # Injeções
│   │   ├── side-effects.tsx      # Efeitos colaterais
│   │   ├── progress.tsx          # Progresso + gráficos
│   │   └── settings.tsx          # Configurações
│   ├── admin/                    # 🛡️ Admin Dashboard
│   │   ├── index.tsx             # Login
│   │   ├── dashboard.tsx         # Overview
│   │   ├── users.tsx             # Gestão usuários
│   │   ├── analytics.tsx         # Analytics
│   │   ├── exports.tsx           # Exportação
│   │   └── settings.tsx          # Config sistema
│   ├── api/                      # API REST
│   │   ├── health.ts             # Health check
│   │   ├── metrics.ts            # Métricas
│   │   └── admin/                # Rotas admin
│   ├── injection/[id].tsx        # Detalhe/edição injeção
│   ├── dose-planner.tsx          # Planejador titulação
│   ├── injection-sites.tsx       # Mapa rotação
│   └── _layout.tsx               # Root layout
├── src/
│   ├── db/                       # Drizzle + SQLite
│   │   ├── schema.ts             # 9 tabelas tipadas
│   │   ├── index.ts              # Conexão + seeds + migrações
│   │   └── migrate.ts            # Script migração
│   ├── hooks/                    # React Query hooks
│   │   ├── useMedications.ts
│   │   ├── useInjections.ts
│   │   ├── useSideEffects.ts
│   │   ├── useWeight.ts
│   │   └── useSettings.ts
│   ├── components/ui/            # Button, Card, Input, Badge, Switch
│   ├── utils/format.ts           # Helpers data/número
│   └── providers/                # QueryClient
├── assets/                       # Ícones, splash, fontes
├── Dockerfile                    # Multi-stage build
├── docker-compose.yml            # App + PG + Redis
├── nginx.conf                    # Reverse proxy + rate limit
├── package.json
├── tsconfig.json
├── tailwind.config.js
└── drizzle.config.ts
```

## 🗄️ Schema do Banco (9 tabelas)

| Tabela | Descrição |
|--------|-----------|
| `medications` | Catálogo (Ozempic, Wegovy, Mounjaro, Zepbound + custom) |
| `user_medications` | Medicamento ativo do usuário + dose atual |
| `injections` | Registro de cada injeção (agendada/realizada/pulada) |
| `side_effects` | Efeitos colaterais vinculados a injeção/med |
| `weight_entries` | Peso, IMC, % gordura, massa muscular |
| `settings` | Key-value para configurações do app |
| `reminders` | Lembretes push agendados |
| `exports` | Histórico de exportações |
| `admin_sessions` | Sessões admin (JWT 24h) |

## 🚀 Quick Start (Desenvolvimento)

```bash
# 1. Clone e instale
git clone <repo> shotsy-clone
cd shotsy-clone
pnpm install  # ou npm install

# 2. Configure variáveis
cp .env.example .env
# Edite .env com suas chaves

# 3. Rode migrações (opcional - auto no primeiro run)
pnpm db:migrate

# 4. Inicie desenvolvimento
pnpm dev
# Abre Expo: pressione 'w' para web, 'a' para Android, 'i' para iOS
```

## 🐳 Deploy na VPS (179.188.57.50)

### Pré-requisitos
- Docker 24+ e Docker Compose 2+
- Domínio apontando para o IP (ex: `shotsy.app`)
- Porta 80/443 liberadas no firewall

### Deploy Single-User (SQLite Local)

```bash
# Na VPS como root
cd /root
git clone <seu-repo> shotsy-clone
cd shotsy-clone

# Configure .env
cp .env.example .env
# Edite: ADMIN_PASSWORD, JWT_SECRET

# Suba
docker compose up -d --build

# Verifique
docker compose logs -f shotsy
```

### Deploy Multi-User (PostgreSQL)

```bash
# Mesmo processo, mas com profile multiuser
docker compose --profile multiuser up -d --build

# Isso sobe: shotsy + postgres + redis
```

### SSL com Let's Encrypt

```bash
# Instale certbot
apt update && apt install -y certbot python3-certbot-nginx

# Gere certificado
certbot --nginx -d shotsy.app -d www.shotsy.app

# Renovação automática já configurada no certbot
```

## 🔐 Acessos

| Serviço | URL | Credenciais |
|---------|-----|-------------|
| App Paciente | `https://shotsy.app` | - |
| Admin Dashboard | `https://shotsy.app/admin` | Senha: `ADMIN_PASSWORD` |
| API Health | `https://shotsy.app/api/health` | - |
| API Metrics | `https://shotsy.app/api/metrics` | Bearer token admin |

## 📱 Build para Stores

```bash
# Android (AAB para Play Store)
eas build --platform android --profile production

# iOS (IPA para App Store)
eas build --platform ios --profile production

# Web (static export)
pnpm build:web
# Output em dist/
```

## 📱 Como obter o APK (sem Android SDK local)

O APK é gerado automaticamente pelo **GitHub Actions** — não é necessário
instalar Android Studio, SDK ou Java na sua máquina.

1. Dê `push` neste repositório (ou abra **Actions → Build Android APK → Run workflow**).
2. Espere o job **Gerar APK** terminar (verde ✅).
3. Clique no job e baixe o artefato **`shotsy-apk`** — dentro dele está o `.apk`.
4. Para anexar o APK a uma **Release**, crie uma tag: `git tag v1.0.0 && git push origin v1.0.0`.

O artefato fica disponível por 90 dias.

### Assinatura do APK

Por padrão o CI gera um keystore efêmero: o APK instala normalmente, mas cada
build tem uma assinatura diferente (não dá para atualizar por cima).

Para assinar com **seu** keystore (recomendado em produção), cadastre estes
secrets em **Settings → Secrets and variables → Actions**:

| Secret | Conteúdo |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | `base64` do seu arquivo `.keystore` / `.jks` |
| `ANDROID_KEYSTORE_PASSWORD` | senha do keystore |
| `ANDROID_KEY_ALIAS` | apelido da chave |
| `ANDROID_KEY_PASSWORD` | senha da chave |

```powershell
# Windows: gerar o base64 do keystore
certutil -encode "C:\caminho\upload.keystore" encoded.txt
```

### Build local (opcional)

```bash
# Gera o projeto nativo em android/ (não precisa de SDK)
npx expo prebuild --platform android

# Compila (aqui sim é necessário o Android SDK + JDK 17)
cd android && ./gradlew assembleRelease
```

## 💊 Gestão de medicamentos

Em **Ajustes** é possível cadastrar, editar e excluir medicamentos por completo:

* **Adicionar medicamento** — escolhe um medicamento do catálogo (Ozempic,
  Wegovy, Mounjaro, Zepbound) ou um personalizado, define dose, unidade,
  frequência (semanal/diária), dia da semana, horário, data de início e notas.
* **Criar medicamento personalizado** — nome, princípio ativo, concentração,
  dose padrão, dose máxima, cor e ícone. Passa a aparecer em todo o app.
* **Editar** — tratamento ou medicamento do catálogo.
* **Excluir** — com confirmação. O tratamento excluído apaga em cascata as
  injeções, efeitos colaterais e lembretes vinculados.
* **Encerrar / Reativar** — histórico preservado; o tratamento sai das listas
  ativas sem perder dados.

## 🔧 Problemas corrigidos nesta revisão

| Problema | Causa | Correção |
| --- | --- | --- |
| Tela ficava em branco / rotas não resolviam | pasta `app/(tabs/)` (grupo de rotas mal nomeado) | renomeada para `app/(tabs)/` |
| Botões não respondiam | `TouchableOpacity` usado sem importar em `settings.tsx` | import corrigido |
| Modais fechavam ao tocar em qualquer lugar | `onTouchStart` no overlay (evento borbulha) | overlay com `Pressable` atrás do conteúdo |
| Botão "Importar Backup" sem ação | `onPress` ausente | modal de importação implementado |
| "Salvar" do peso não gravava | update não implementado | `useUpdateWeightEntry` criado e ligado |
| Crash `Text is not defined` | `Card.tsx` usava `<Text>` sem importar | import corrigido |
| Crash ao salvar injeções/efeitos | colunas de data gravavam `Date.now()` onde o Drizzle exige `Date` | timestamps viraram `INTEGER` (ms) em todo o schema |
| `updatedAt` inexistente em `side_effects` | coluna inexistente no `set()` | removida |
| `sql` não definido em `useSideEffects` | import faltando | import corrigido |
| `eq`/`desc`/`asc` inexistentes em `@/db/schema` | schema não reexportava os operadores | reexport implementado |
| Erros de sintaxe JSX | fragmentos `<></>` ausentes, `style` duplicado, `height: 55%` | corrigidos |
| Assets `.png` ausentes | `app.json` apontava para PNGs inexistentes | PNGs gerados a partir do design |
| `expo-secure-store` ausente | import sem dependência | dependência adicionada |
| Painel admin vazio | `_layout` renderizava `children` (nunca passado) | usa `<Slot/>` + redirecionamento |
| `SegmentedControlIOS` removido do RN | API inexistente no RN 0.73 | substituído por `Button` do design system |
| Planejador criava injeções com dose `0` | dose nunca era preenchida | dose/unidade herdadas do tratamento |
| 136 erros de tipo | — | `tsc --noEmit` limpo |

### Segunda rodada (relatada após o primeiro APK)

| Problema | Causa | Correção |
| --- | --- | --- |
| **Excluir não funcionava** em Efeitos Colaterais | `onPress: () => { /* delete mutation */ }` — corpo vazio | criado `useDeleteSideEffect` e ligado ao botão |
| **Excluir não funcionava** no Planejador de Doses | botão sem `onPress` no item "Excluir" | ligado a `useDeleteInjection` |
| Excluir na tela da injeção não sumia da lista | usava `db.delete` direto, sem invalidar consultas | passa a usar `useDeleteInjection` + volta para a lista |
| **Tema claro/escuro não fazia nada** | a opção era salva no banco, mas nenhuma tela lia | sistema de tema real (`src/theme`) com paletas e `themed()` |
| **Faltava botão voltar** em Planejador de Doses, Rotação de Locais e nas 5 telas do admin | cabeçalhos sem navegação | novo componente `ScreenHeader` com botão voltar |
| Tela da injeção "voltava sozinha" | no primeiro render a lista ainda estava vazia e caía no `else` que chamava `router.back()` | busca direta por id (`useInjection`) com estado de carregamento |
| **Resetar App** não surtia efeito | o banco era limpo, mas o cache do React Query continuava com os dados | `useResetApp()` limpa o cache e recria catálogo + configurações |

## 🧪 Testes

```bash
# Lint
pnpm lint

# Type check
npx tsc --noEmit

# Testes (configure Jest + React Native Testing Library)
pnpm test
```

## 🔧 Scripts Úteis

```bash
pnpm dev              # Expo dev server
pnpm build:web        # Export web estático
pnpm db:generate      # Gerar migrações Drizzle
pnpm db:migrate       # Rodar migrações
pnpm db:studio        # Drizzle Studio (GUI)
pnpm lint             # ESLint + Prettier
```

## 📊 Monitoramento

- **Health Check**: `GET /api/health` (usado pelo Docker)
- **Métricas**: `GET /api/metrics` (Prometheus-ready)
- **Logs**: `docker compose logs -f shotsy`
- **Nginx Access**: `/var/log/nginx/access.log`

## 🔒 Segurança

- Rate limiting: 100 req/min (API), 20 req/min (Admin)
- Helmet.js headers de segurança
- JWT admin com expiração 24h
- bcrypt para senhas (quando multi-user)
- CORS configurado
- SQLite WAL mode para concorrência

## 🗺️ Roadmap

- [ ] Sincronização cloud (Supabase/Firebase)
- [ ] Integração Apple Health / Google Fit
- [ ] IA para sugestão de dose baseada em padrões
- [ ] Compartilhamento com médico (link temporário)
- [ ] Modo offline-first completo
- [ ] PWA com service worker
- [ ] Testes E2E (Detox/Playwright)
- [ ] Internacionalização (i18n)

## 📄 Licença

MIT License - Veja [LICENSE](LICENSE) para detalhes.

## 🤝 Contribuindo

1. Fork o projeto
2. Crie branch: `git checkout -b feature/nova-funcionalidade`
3. Commit: `git commit -m 'feat: adiciona X'`
4. Push: `git push origin feature/nova-funcionalidade`
5. Abra Pull Request

## 📞 Suporte

- Issues: GitHub Issues
- Email: suporte@shotsy.app
- Docs: `/docs` (em construção)

---

**Feito com ❤️ para a comunidade GLP-1**  
*Shotsy Clone não é afiliado ao Shotsy original*