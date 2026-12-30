# Stage 1: Build React + Vite production bundle
FROM node:22-alpine AS builder

WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci

COPY . .
ARG VITE_GOV_API_BASE=/
ENV VITE_GOV_API_BASE=${VITE_GOV_API_BASE}
RUN npm run build

# Stage 2: Serve static SPA + Reverse Proxy /api/ via Nginx
FROM nginx:1.27-alpine AS runtime

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
    CMD wget -qO- http://127.0.0.1/healthz || exit 1
