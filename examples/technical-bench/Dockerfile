FROM node:22-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY schemas ./schemas
COPY service ./service
CMD ["node", "service/main.ts"]
