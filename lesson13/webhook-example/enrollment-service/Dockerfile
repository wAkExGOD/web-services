FROM node:20-alpine
WORKDIR /app

COPY enrollment-service/package.json ./
RUN npm install

COPY enrollment-service/tsconfig.json ./
COPY enrollment-service/src ./src

COPY proto ./proto

RUN npm run build
CMD ["node", "dist/main.js"] 