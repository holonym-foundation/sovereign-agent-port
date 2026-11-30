# Hardened Single-Tenant Sovereign Agent Port Container
FROM node:24-alpine

WORKDIR /app

# Create unprivileged sovereign runtime user
RUN addgroup -S portgroup && adduser -S portuser -G portgroup

COPY --chown=portuser:portgroup package.json ./
COPY --chown=portuser:portgroup core ./core
COPY --chown=portuser:portgroup connectors ./connectors
COPY --chown=portuser:portgroup demo ./demo

USER portuser

ENV NODE_ENV=production
ENV SOVEREIGN_HOST=0.0.0.0
ENV PORT=3400

EXPOSE 3400

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3400/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "demo/server.mjs"]
