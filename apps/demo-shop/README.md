# demo-shop — a multi-service back end and its semantic tests

The services of a fictional online shop, and their **semantic** integration tests. It is the example the library
is tested against on the back end, and it also serves as its showcase. Its suites keep a few realistic gaps on
purpose, so that the report has something to show.

```
orders         POST /orders → GET catalog /products/:sku (the price) → orders table → POST inventory /reservations
               (giftWrap: the order is wrapped as a gift. An Idempotency-Key header places an order once)
               POST /api/orders: the same order, on the route kept for older clients
               GET /orders (the signed-in customer's history, latest first, hidden orders left out)
               GET /orders/:id (the customer reads their own order, support reads any)
               POST /orders/:id/hide (the customer hides an order from their history)
               POST /orders/:id/cancel (the customer, or support) → POST inventory /releases if confirmed
               → bus OrderCancelled (orders connects to the bus at start-up when it answers, otherwise
               at the first event, so the get started runs without a bus)
               POST /orders/:id/refund (support only) → POST payment provider /refunds
inventory      POST /reservations → stock table → bus OrderConfirmed | StockShortage
               POST /releases → stock table (the units of a cancelled order come back)
               GET /stock?skus=a,b (for everyone: the units, and the day the next delivery is expected)
               POST /restocks (the warehouse: units arrived, or the expected day) → bus StockReplenished
               when a sold-out product comes back
notifications  consumes OrderConfirmed | StockShortage | OrderShipped | CustomerRegistered | CustomerDeleted
               → POST /mailer/v1/messages (the mail provider)
               → Redis notified:<template>:<orderId|customerId> (a redelivered event does not send the mail again)
               POST /stock-alerts, DELETE /stock-alerts/:id (a visitor, without a session) → Redis
               stock-alert:<sku>:<id>. Consumes StockReplenished → one back-in-stock mail per alert, then the
               alert is forgotten
               WebSocket /live (the customer token as a subprotocol, after "bearer"): relays OrderShipped and
               OrderDelivered to the one customer they name, as orderShipped | orderDelivered frames.
               The customer sends { type: mute, orderId } → a muted frame, and nothing more about that order
               on this channel
               GET /live/events (customer token in an Authorization Bearer header): the same news as
               Server-Sent Events, event: orderShipped | orderDelivered, data: the rest of the frame
               socket.io (default path, token in an Authorization Bearer header): each piece of news is an
               event of its own name. emit('mute', { orderId }) → muted
customers      POST /customers (sign-up) → customers tables → bus CustomerRegistered
               POST /sessions (sign-in, locked after 5 failures) → customer token
               /customers/me: profile, addresses, deletion (anonymises → bus CustomerDeleted)
               GET /customers/:id (support) · GET /delivery-addresses/:email (service token)
catalog        MongoDB: products, price_history and reviews collections (catalog database)
               GET /products/:sku, GET /categories/:category/products (products on sale, for everyone,
               with their photos and description)
               GET /products/:sku/reviews (for everyone) · POST /products/:sku/reviews (the customer, whose
               first name is asked from customers, GET /customers/me with the customer's token)
               POST /products, /products/:sku/publish|withdraw, PUT /products/:sku/price (the merchandiser)
               → bus PriceChanged | ProductWithdrawn
shipping       consumes OrderConfirmed (→ a shipment, its address read from customers) | OrderCancelled (→ stopped)
               POST /shipments/:id/dispatch (the warehouse) → POST carrier /labels → bus OrderShipped
               POST /carrier-webhooks/delivered (the carrier's token) → bus OrderDelivered
               GET /orders/:orderId/shipment (the customer tracks their parcel) · GET /shipments/:id
shared/        the JSON HTTP server, env reading, tokens and the stack lock, shared by the services
storefront/    the shop's front end, in Angular and without a framework, and the suite played against both
get-started/   the get started of the library's README, followed to the letter against orders
get-started-front/  the documentation site's front tutorial, followed to the letter against the vanilla storefront
tutorials/     the starting points and solutions of the documentation site's tutorials
```

Each service has `src/` (pure logic and adapters), `test/unit/` (Vitest, run by `npm run test:unit` at the root)
and `test/integration/` (the semantic-cucumber suite, laid out as described in
[Project structure](https://semantic-cucumber.dev/docs/start/project-structure)).

## Running

```bash
docker compose -f apps/demo-shop/docker-compose.yml up -d --build --wait   # the stack, in the integration-test topology
npm run ti -w @demo-shop/orders          # or inventory, notifications, customers, catalog, shipping
npm run ti:dry -w @demo-shop/orders      # matches the steps, without a stack
docker compose -f apps/demo-shop/docker-compose.yml down --volumes
```

`npm run ti:run -w @demo-shop/orders` (or any other service) does everything in one go with
`semantic-cucumber run`. It brings up the service and its engines, runs the suite, serves the report and tears
everything down (`<service>/semantic-cucumber.json`). It is the only launcher that plays the
[ways of doing](https://semantic-cucumber.dev/docs/steps/ways-of-doing). "Alice orders …" goes through the current
route `POST /orders` and, once more, through the old `POST /api/orders` kept for older clients. It is one use case
with two routes (`http: { current, legacy }`), and the same result is required from both. Cucumber started
otherwise plays the default way only.

## Engines — MySQL or Postgres, Kafka or RabbitMQ

orders, inventory, customers and shipping write through a port (`OrderStore` and `StockStore`, for instance). The
adapter is chosen by the scheme of `DATABASE_URL` (`mysql://` or `postgres://`), and the same image runs on both.
There is one compose profile per engine. `mysql` is the default (`.env`), `postgres` is on demand.

```bash
COMPOSE_PROFILES=postgres SHOP_DATABASE_URL=postgres://shop:shop@postgres:5432/shop \
  docker compose -f apps/demo-shop/docker-compose.yml up -d --build --wait     # Postgres on 5433
```

`postgres/init.sql` repeats the tables of `mysql/init.sql`. The MySQL audit database is a **schema** there, so
`audit.order_events` reads the same on both. The **contract tests** play the same suite against each adapter and
name the one that breaks the port, where an integration test would only see a wrong status:

```bash
COMPOSE_PROFILES=mysql,postgres docker compose -f apps/demo-shop/docker-compose.yml up -d --wait mysql postgres
npm run test:contract -w @demo-shop/orders      # or inventory, customers, shipping
npm run test:contract -w @demo-shop/catalog     # against MongoDB, on 27018
```

The bus follows the same rule. Each service reaches it through a port. For instance, inventory publishes through
`InventoryEventPublisher` and notifications consumes through `EventFeed`. The adapter is chosen by the scheme of `BROKER_URL` (`kafka://` or
`amqp://`). The `kafka` profile is the default and `rabbitmq` is on demand. On RabbitMQ, the services publish to
the `shop` topic exchange, and the routing key is the name of the Kafka topic.

One **stack** per axis, composed at launch. The integration tests do not change from one stack to the other:

```bash
npm run ti:run -w @demo-shop/orders -- --stack postgres
npm run ti:run -w @demo-shop/inventory -- --stack postgres,rabbit     # default: mysql,kafka
npm run ti:run -w @demo-shop/notifications -- --stack rabbit          # default: kafka
```

inventory is **half migrated** to RabbitMQ. Its `rabbit` stack plays only the scenarios tagged `@migrated`
(`"tags": "@migrated"`), while the old `kafka` stack plays them all. `--tags <expr>` narrows the filter by hand. The
report header names the stack, the tag filter and how many of the declared scenarios were played.

`--all-scenarios` plays the stack without its filter and shows where the migration stands. Untagged scenarios that
already pass on RabbitMQ are listed as ready to tag. A tagged scenario that fails is a regression (exit code 1).
An untagged scenario that fails is expected (exit code 0).

```bash
npm run ti:run -w @demo-shop/inventory -- --stack postgres,rabbit --all-scenarios
```

`--stack all` plays each entry of `"matrix"` (for inventory, `mysql + kafka` then `postgres + rabbit`), one run
each, and merges them into a "scenario × stack" report that points out what differs from one stack to the other.
`--no-serve` writes the report without serving it, so the command returns.

```bash
npm run ti:run -w @demo-shop/inventory -- --stack all --no-serve
```

See [Stacks](https://semantic-cucumber.dev/docs/run/stacks) for the configuration behind these options.

## The integration-test topology — each service tested alone

A service is never wired to its real peers. Every HTTP peer is the `partners` WireMock (catalog, inventory and the
payment provider for orders, customers for catalog, customers and the carrier for shipping, the mail provider for
notifications). notifications and shipping consume topics that only their own suite feeds (`notifications-ti.*`,
`shipping-ti.*`). Without this isolation, the real notifications would react to the events the inventory suite
makes inventory emit, and its mails would land in the observation windows of another suite. Wiring the real peers
together is the end-to-end topology, which this bench does not set up.

## Authentication

`shared/src/tokens.ts` signs HS256 JWTs with the secret shared in the compose file (`x-auth-secret`). A token names
its kind, one of customer, support, merchandiser, warehouse or service. orders requires a signed-in token, and the
customer is whoever the token names. inventory reserves and releases stock only for a **service** token carrying the `reserve`
right (401 without a valid token, 403 without the right). customers issues the customer token at sign-in (`POST /sessions`)
and gives a delivery address only to a service token carrying `read-addresses`. The suites sign their tokens with
the same module.

Host ports are shifted from the usual ones, so the stack can run beside another one. They are MySQL 3307, Postgres 5433,
Kafka 9095, RabbitMQ 5673, MongoDB 27018, Redis 6380, WireMock 9091, services 3001-3006.
