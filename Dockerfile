FROM oven/bun:1.4.4 AS build
WORKDIR /app
COPY . .
RUN bun install --frozen-lockfile --ignore-scripts && bun --filter @actv/platform build

FROM oven/bun:1.4.4 AS runtime-deps
WORKDIR /app
COPY . .
RUN bun install --frozen-lockfile --production --ignore-scripts

FROM oven/bun:1.4.4-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=runtime-deps --chown=bun:bun /app /app
COPY --from=build --chown=bun:bun /app/apps/platform/dist /app/apps/platform/dist
RUN mkdir /app/.data && chown bun:bun /app/.data
USER bun
EXPOSE 3100 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD ["bun", "scripts/healthcheck.ts"]
CMD ["bun", "apps/api/src/main.ts"]
