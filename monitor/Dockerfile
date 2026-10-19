# syntax=docker/dockerfile:1
# The scrapme monitor for CapRover (captain-definition in the repository root points here; the build context is the
# repository, only monitor/ is used). One Node process: the JSON API + the built dashboard. CouchDB is external.

# ---------- build: server (tsc) + dashboard (vite) ----------
FROM node:26-bookworm-slim AS build
WORKDIR /monitor
COPY monitor/package*.json ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
COPY monitor/tsconfig*.json ./
COPY monitor/src ./src
COPY monitor/web ./web
RUN npm run build

# ---------- runtime ----------
FROM node:26-bookworm-slim AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3100
WORKDIR /monitor
COPY monitor/package*.json ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi \
 && rm -rf /root/.npm /tmp/*
COPY --from=build /monitor/dist ./dist
COPY --from=build /monitor/web/dist ./web/dist

USER node
EXPOSE 3100
CMD ["node", "dist/index.js"]
