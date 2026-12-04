# syntax=docker/dockerfile:1.7
# Sovereign Agent Port — Hardened Multi-Stage Cloud Run Container
# Zero external npm dependencies; runs unprivileged on a pinned Node 24 Alpine base.

# -----------------------------------------------------------------------------
# Stage 1: Stage and verify minimal production runtime files
# -----------------------------------------------------------------------------
FROM node:24.23.0-alpine AS builder

WORKDIR /build

COPY package.json ./
COPY core ./core
COPY connectors ./connectors
COPY demo ./demo

# Strip test suites from the runtime artifact and syntax-check the server entrypoint
RUN rm -rf core/*.test.mjs demo/test connectors/*/test \
  && node --check demo/server.mjs

# -----------------------------------------------------------------------------
# Stage 2: Hardened non-root production runtime image
# -----------------------------------------------------------------------------
FROM node:24.23.0-alpine AS runtime

WORKDIR /app

# Create a dedicated unprivileged system user with no login shell
RUN addgroup -S -g 10001 portgroup \
  && adduser -S -u 10001 -G portgroup -H -s /sbin/nologin portuser

COPY --from=builder --chown=portuser:portgroup /build/package.json ./package.json
COPY --from=builder --chown=portuser:portgroup /build/core ./core
COPY --from=builder --chown=portuser:portgroup /build/connectors ./connectors
COPY --from=builder --chown=portuser:portgroup /build/demo ./demo

ENV NODE_ENV=production
ENV SOVEREIGN_HOST=0.0.0.0
ENV PORT=3000

EXPOSE 3000

USER portuser

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e "const port = process.env.PORT || 3000; fetch('http://127.0.0.1:' + port + '/healthz').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "demo/server.mjs"]
