# ---------- 1) Build do front-end (Expo Web) ----------
FROM node:20-alpine AS web-builder
WORKDIR /app
RUN npm install -g pnpm@9
COPY package.json pnpm-lock.yaml* ./
# --ignore-scripts: o better-sqlite3 (nativo) só é necessário na API, não no bundle web
RUN pnpm install --no-frozen-lockfile --ignore-scripts
COPY . .
RUN CI=1 pnpm build:web

# ---------- 2) Dependências da API (compila o better-sqlite3) ----------
FROM node:20-alpine AS api-deps
WORKDIR /api
RUN apk add --no-cache python3 make g++
COPY src/api/package.json ./
RUN npm install --omit=dev

# ---------- 3) Imagem final: Node + Nginx ----------
FROM node:20-alpine AS runner
RUN apk add --no-cache nginx wget && mkdir -p /run/nginx /data
WORKDIR /app

COPY --from=web-builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/nginx.conf
COPY --from=api-deps /api/node_modules ./node_modules
COPY src/api/server.js ./src/api/server.js
COPY docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

ENV NODE_ENV=production
VOLUME ["/data"]
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -q --spider http://127.0.0.1/health || exit 1

ENTRYPOINT ["/docker-entrypoint.sh"]
