FROM node:24.24.0-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS build
WORKDIR /build/frontend
COPY map-ui/ /build/map-ui/
COPY frontend/package*.json frontend/.npmrc ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM nginx:1.27.5-alpine@sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10
COPY deploy/nginx/*.conf /opt/genieanalytics-nginx/
COPY --chmod=755 deploy/nginx/render-config.sh /docker-entrypoint.d/05-genieanalytics-config.sh
COPY --from=build /build/frontend/dist /usr/share/nginx/html/analytics
EXPOSE 80 443
