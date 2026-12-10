# KAD Marketplace API (server/) for the VPS. Settings come from /etc/stack/apps/kad.env,
# mounted as server/.env (read by dotenv), exactly the same names as on Railway.
FROM node:22-bookworm-slim
WORKDIR /app/server
ENV NODE_ENV=production
COPY server/package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY server/ ./
RUN mkdir -p uploads/branding backups
EXPOSE 8080
CMD ["node", "server.js"]
