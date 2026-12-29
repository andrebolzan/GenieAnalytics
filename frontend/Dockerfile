FROM node:22-alpine AS frontend-build
WORKDIR /build/frontend
COPY map-ui/ /build/map-ui/
COPY frontend/package.json frontend/package-lock.json frontend/.npmrc ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM nginx:stable-alpine
ARG NGINX_CONFIG=deploy/nginx/default.conf
COPY $NGINX_CONFIG /etc/nginx/conf.d/default.conf
COPY --from=frontend-build /build/frontend/dist /usr/share/nginx/html/analytics
COPY arquitetura.html /usr/share/nginx/html/analytics/arquitetura.html
EXPOSE 80
COPY UIREG.html /usr/share/nginx/html/analytics/UIREG.html
