# Stage 1: Install dependencies & build frontend bundle
FROM node:22-slim AS builder

WORKDIR /app

# Copy dependency manifests first for layer caching
COPY package.json package-lock.json* bun.lock* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install --no-audit --no-fund; fi

# Copy application source
COPY . .

# Optional build-time Vite variable (override with --build-arg if customized)
ARG VITE_OWNER_CONSOLE_PATH="/asli-console"
ENV VITE_OWNER_CONSOLE_PATH=${VITE_OWNER_CONSOLE_PATH}

# Build production Vite SPA into /app/dist
RUN npm run build

# Stage 2: Production runtime
FROM node:22-slim AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV NODE_OPTIONS="--max-old-space-size=1024"

# Install curl for lightweight container healthcheck
RUN apt-get update \
  && apt-get install -y --no-install-recommends curl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Copy built application and runtime dependencies
# Note: tsx is in dependencies (package.json) and used by `npm start`
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/public ./public
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/src ./src
COPY --from=builder /app/tsconfig.json ./tsconfig.json
COPY --from=builder /app/firebase-applet-config.json ./firebase-applet-config.json
COPY --from=builder /app/ecosystem.config.cjs ./ecosystem.config.cjs

# Prepare persistent writable directories for non-root user
RUN mkdir -p /app/uploads /app/backups \
  && chown -R node:node /app

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3000/api/workspace/persistence-status || exit 1

CMD ["npm", "start"]
