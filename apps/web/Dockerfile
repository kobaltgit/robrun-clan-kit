FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@12.6.0 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/web/package.json ./apps/web/
COPY apps/bot/package.json ./apps/bot/
COPY packages/db/package.json ./packages/db/
COPY packages/shared/package.json ./packages/shared/
RUN pnpm install --no-frozen-lockfile

FROM deps AS builder
COPY packages ./packages
COPY apps/web ./apps/web
COPY data ./data
RUN mkdir -p /app/apps/web/public/icons /app/apps/web/public/maps /app/apps/web/public/tiles
RUN pnpm --filter @robrun/shared build && \
    pnpm --filter @robrun/db build && \
    pnpm --filter @robrun/web build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

COPY --from=builder /app/apps/web/.next/standalone ./
COPY --from=builder /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder /app/apps/web/public ./apps/web/public
COPY --from=builder /app/packages/db/drizzle ./packages/db/drizzle
COPY --from=builder /app/packages/db/dist ./packages/db/dist
COPY --from=builder /app/data ./data

# Copy db runtime migrate runner
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/db/node_modules ./packages/db/node_modules

EXPOSE 3000
CMD ["sh", "-c", "node packages/db/dist/migrate.js && node apps/web/server.js"]
