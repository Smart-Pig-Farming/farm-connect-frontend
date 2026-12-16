# ---------- Build stage ----------
FROM node:22-alpine AS build
WORKDIR /app

# Install dependencies (cached unless package files change)
COPY package.json package-lock.json ./
RUN npm ci

# Vite bakes VITE_* variables into the bundle at build time,
# so they must be passed as build args:
#   docker build --build-arg VITE_API_URL=https://api.example.com/api \
#                --build-arg VITE_WS_URL=https://api.example.com -t farm-connect-frontend .
ARG VITE_API_URL
ARG VITE_WS_URL
ENV VITE_API_URL=$VITE_API_URL \
    VITE_WS_URL=$VITE_WS_URL

COPY . .
RUN npm run build

# ---------- Runtime stage ----------
FROM nginx:1.27-alpine AS runtime

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
