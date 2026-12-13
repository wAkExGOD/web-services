FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY client ./client
RUN npm run build:ui

FROM nginx:alpine
COPY client/nginx.conf /etc/nginx/conf.d/default.conf
COPY client/index.html client/app.js /usr/share/nginx/html/
COPY --from=build /app/client/dist/styles.css /usr/share/nginx/html/styles.css
