FROM node:22-alpine AS app
ENV NODE_ENV=production PORT=3080 HOST=0.0.0.0 SERVE_FRONTEND=false
WORKDIR /opt/app/backend
COPY backend/package.json backend/package-lock.json ./
COPY backend/vendor ./vendor
RUN npm ci --omit=dev --no-audit --no-fund
COPY backend/src ./src
EXPOSE 3080
CMD ["npm", "start"]
