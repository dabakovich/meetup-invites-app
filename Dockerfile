FROM node:24-bookworm-slim AS build
WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
# The React Router CLI is a dev dependency, even for production builds.
RUN npm ci --include=dev

COPY react-router.config.ts tsconfig.json vite.config.ts ./
COPY app ./app
COPY public ./public
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/build ./build
COPY package.json ./
COPY migrations ./migrations
COPY scripts/serve.mjs ./scripts/serve.mjs
RUN install -d -m 0700 -o node -g node /app/data

USER node
# Coolify supplies PORT at runtime from Ports Exposes.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node", "scripts/serve.mjs"]
