FROM node:20-alpine AS app
ENV NODE_ENV=production PORT=3080 HOST=0.0.0.0 SERVE_FRONTEND=false
WORKDIR /opt/app/backend
COPY backend/package.json backend/package-lock.json ./
COPY backend/vendor ./vendor
RUN npm install --omit=dev --verbose
COPY backend/src ./src
EXPOSE 3080
CMD ["npm", "start"]
