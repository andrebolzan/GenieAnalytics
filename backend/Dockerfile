FROM node:24.24.0-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS base
WORKDIR /opt/app/backend
COPY backend/package*.json ./
COPY backend/vendor ./vendor
RUN npm ci --omit=dev --no-audit --no-fund

FROM base AS runtime
RUN apk add --no-cache postgresql18-client=18.7-r1 mongodb-tools=100.14.1-r5 age=1.4.0-r0 \
 && mkdir -p /backups/postgresql /backups/mongodb \
 && chown -R node:node /backups && chmod -R 700 /backups
COPY backend/src ./src
RUN chmod -R a+rX src vendor package.json
ENV NODE_ENV=production PORT=3080 HOST=0.0.0.0
USER node
CMD ["node", "src/server.mjs"]

FROM runtime AS qa
COPY deploy/qa/init-mongo.js ./scripts/fixture.cjs
COPY backend/scripts ./scripts
COPY backend/test ./test

FROM base AS integration
WORKDIR /opt/app/test/integration
COPY test/integration/package*.json ./
RUN npm ci --include=dev --no-fund --no-audit && apk add --no-cache chromium
COPY backend/src /opt/app/backend/src
COPY test/integration/ ./
USER node

FROM runtime AS production
COPY --chmod=644 backend/scripts/migrate-login-lifecycle.mjs ./scripts/
