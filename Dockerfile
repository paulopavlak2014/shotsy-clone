# Multi-stage build for Expo Web + API
FROM node:20-alpine AS base
WORKDIR /app
RUN npm install -g pnpm@9

# Install dependencies
FROM base AS deps
COPY package.json pnpm-lock.yaml* ./
RUN pnpm install --no-frozen-lockfile

# Build web assets
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm build:web

# Production image with Nginx
FROM nginx:alpine AS runner
WORKDIR /app

# Copy built web assets
COPY --from=builder /app/dist /usr/share/nginx/html

# Copy nginx config
COPY nginx.conf /etc/nginx/nginx.conf

# Copy API server (Node.js for /api routes)
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/src/api ./src/api
COPY --from=builder /app/package.json ./package.json

# Install production deps for API
RUN pnpm install --prod --ignore-scripts

EXPOSE 80 3000

# Start script: nginx + API server
COPY docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

ENTRYPOINT ["/docker-entrypoint.sh"]