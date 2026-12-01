# ---------- Build stage ----------
FROM node:20-alpine AS build
WORKDIR /app

# Install dependencies first (leverages Docker layer caching).
COPY package.json ./
RUN npm install

# Build-time env vars (e.g. VITE_GOOGLE_CLIENT_ID) are injected here via
# `docker compose build --build-arg ...` or `build.args` in compose, then
# exposed to Vite as environment variables.
ARG VITE_GOOGLE_CLIENT_ID
ARG VITE_FX_API
ENV VITE_GOOGLE_CLIENT_ID=$VITE_GOOGLE_CLIENT_ID
ENV VITE_FX_API=$VITE_FX_API

COPY . .
RUN npm run build

# ---------- Serve stage ----------
FROM caddy:2-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /usr/share/caddy
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -qO- http://localhost/ >/dev/null 2>&1 || exit 1
