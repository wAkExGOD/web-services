FROM node:20-alpine
WORKDIR /app

COPY courses-service/package.json ./
RUN npm install


COPY courses-service/tsconfig.json ./
COPY courses-service/src ./src
 
COPY proto ./proto

RUN npm run build
CMD ["node", "dist/main.js"]