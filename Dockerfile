FROM node:22-alpine AS frontend-build
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM node:22-alpine AS app
ENV NODE_ENV=production PORT=3080 HOST=0.0.0.0 FRONTEND_DIST=/opt/app/frontend/dist
WORKDIR /opt/app/backend
COPY backend/package.json backend/package-lock.json ./
COPY backend/vendor ./vendor
COPY --from=frontend-build /build/frontend/dist /opt/app/frontend/dist
RUN npm ci --omit=dev && npm cache clean --force
COPY backend/src ./src
EXPOSE 3080
CMD ["npm", "start"]
