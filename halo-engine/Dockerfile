# Halo Engine
FROM node:22-alpine
WORKDIR /app
COPY . .
# Run as a normal user, not root.
RUN chown -R node:node /app
USER node
# Hosts choose the port and pass it in PORT (Render uses 10000, Fly 8080). One public port only,
# so the extra fast-loading ports and the separate password-manager port are off.
ENV NODE_ENV=production PORT=8080 SHARDS=0 VAULT_PORT=0 LOG_FORMAT=json
EXPOSE 8080
# /healthz answers while the process is alive.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/healthz" || exit 1
CMD ["node", "server.js"]
