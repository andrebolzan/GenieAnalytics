FROM node:22-alpine AS frontend-build
WORKDIR /build/frontend
COPY map-ui/ /build/map-ui/
COPY frontend/package*.json frontend/.npmrc ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM nginx:1.27-alpine
COPY deploy/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=frontend-build /build/frontend/dist /usr/share/nginx/html/analytics
EXPOSE 80
