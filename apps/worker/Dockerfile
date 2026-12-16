FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/customer/package.json ./apps/customer/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY apps/worker/package.json ./apps/worker/package.json
COPY packages/db/package.json ./packages/db/package.json
COPY packages/validation/package.json ./packages/validation/package.json

RUN npm ci --no-audit --no-fund

COPY packages ./packages
COPY apps/worker ./apps/worker

RUN npm run generate -w packages/db \
  && npm run build -w packages/db \
  && npm run build -w packages/validation \
  && npm run build -w apps/worker \
  && npm prune --omit=dev \
  && mkdir -p apps/worker/node_modules

FROM node:22-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder --chown=node:node /app/package.json ./package.json
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/packages/db/package.json ./packages/db/package.json
COPY --from=builder --chown=node:node /app/packages/db/dist ./packages/db/dist
COPY --from=builder --chown=node:node /app/packages/db/generated ./packages/db/generated
COPY --from=builder --chown=node:node /app/packages/validation/package.json ./packages/validation/package.json
COPY --from=builder --chown=node:node /app/packages/validation/dist ./packages/validation/dist
COPY --from=builder --chown=node:node /app/apps/worker/package.json ./apps/worker/package.json
COPY --from=builder --chown=node:node /app/apps/worker/node_modules ./apps/worker/node_modules
COPY --from=builder --chown=node:node /app/apps/worker/dist ./apps/worker/dist

USER node

CMD ["npm", "run", "start", "-w", "apps/worker"]
