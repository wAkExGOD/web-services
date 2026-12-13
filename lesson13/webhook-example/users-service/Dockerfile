FROM node:20-alpine
WORKDIR /app

COPY users-service/package.json ./
RUN npm install

COPY users-service/tsconfig.json ./
COPY users-service/src ./src

COPY proto ./proto

RUN npm run build
CMD ["node", "dist/main.js"]
 