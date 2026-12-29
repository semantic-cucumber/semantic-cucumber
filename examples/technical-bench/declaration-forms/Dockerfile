FROM node:22-alpine
WORKDIR /app
RUN npm install --no-audit --no-fund mysql2@3
COPY service ./service
CMD ["node", "service/main.ts"]
