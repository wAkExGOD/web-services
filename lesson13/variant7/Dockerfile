FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY common.js events.js webhooks.js users.proto ./
COPY services ./services
