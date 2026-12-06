# The suite of orders laid out as in demo-shop: its steps import ../shared/src by a relative path.
FROM node:22-bookworm
WORKDIR /app/demo-shop/orders
COPY packs ./packs
COPY suite.package.json ./package.json
RUN npm install --no-audit --no-fund
COPY --from=demo-shop shared/src /app/demo-shop/shared/src
COPY --from=demo-shop orders/openapi.json ./
COPY --from=suite . ./test/integration
COPY cucumber.mjs semantic-cucumber.json ./
ENV NODE_OPTIONS="--import tsx"
CMD ["npx", "semantic-cucumber", "run", "--no-serve"]
