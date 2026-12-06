# One image recipe for the three services: they only differ by folder, and the
# shared module sits beside them, so the build context is the bench root.
FROM node:22-alpine
ARG SERVICE
WORKDIR /app
COPY shared/src ./shared/src
COPY ${SERVICE}/package.json ./${SERVICE}/
RUN cd ${SERVICE} && npm install --omit=dev --no-audit --no-fund
COPY ${SERVICE}/src ./${SERVICE}/src
WORKDIR /app/${SERVICE}
CMD ["node", "src/main.ts"]
