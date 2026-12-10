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