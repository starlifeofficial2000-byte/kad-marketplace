# KAD Marketplace website (client/) for the VPS: built once, then served by a tiny Caddy
# that passes /api, /socket.io, /uploads and /sitemap.xml to the API on the same address.
FROM node:22-bookworm-slim AS build
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci --no-audit --no-fund
COPY client/ ./
# Optional VITE_* settings from Railway's website service (Google Analytics etc.), saved by install.sh.
COPY --from=settings kad-web.env ./.env.production.local
# The API is on the same address as the website, so the address is left empty on purpose.
ENV VITE_API_SERVER= VITE_SERVER_URL= VITE_API_URL= VITE_SOCKET_URL=
RUN npm run build

FROM caddy:2-alpine
COPY deploy/vps/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/client/dist /srv
