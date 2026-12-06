-- The same tables as mysql/init.sql: the integration suites must not tell the engines apart.
CREATE TABLE orders (
  id        VARCHAR(36)  NOT NULL PRIMARY KEY,
  customer  VARCHAR(255) NOT NULL,
  sku       VARCHAR(64)  NOT NULL,
  quantity  INTEGER      NOT NULL,
  status    VARCHAR(32)  NOT NULL,
  unit_price INTEGER     NOT NULL DEFAULT 0,
  visibility VARCHAR(16) NOT NULL DEFAULT 'SHOWN',
  packaging VARCHAR(16) NOT NULL DEFAULT 'PLAIN',
  -- The key a client sends with an order, to get it back rather than place it twice.
  idempotency_key VARCHAR(64) NULL,
  placed_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE stock (
  sku       VARCHAR(64)  NOT NULL PRIMARY KEY,
  available INTEGER      NOT NULL,
  expected_back VARCHAR(10) NULL
);

-- customers → customers, customer_addresses. The account row outlives a deletion, anonymized,
-- because past orders still refer to it.
CREATE TABLE customers (
  id            VARCHAR(36)  NOT NULL PRIMARY KEY,
  email         VARCHAR(255) NOT NULL UNIQUE,
  name          VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  status        VARCHAR(16)  NOT NULL DEFAULT 'ACTIVE',
  failed_logins INTEGER      NOT NULL DEFAULT 0,
  -- Epoch milliseconds: a plain number reads the same on both engines, where a timestamp would not.
  locked_until  BIGINT       NULL
);

CREATE TABLE customer_addresses (
  id          VARCHAR(36)  NOT NULL PRIMARY KEY,
  customer_id VARCHAR(36)  NOT NULL,
  line        VARCHAR(255) NOT NULL,
  postal_code VARCHAR(16)  NOT NULL,
  city        VARCHAR(128) NOT NULL,
  preference  VARCHAR(16)  NOT NULL DEFAULT 'OTHER'
);

-- shipping → shipments: one per confirmed order, with the address it goes to and the carrier's tracking number.
CREATE TABLE shipments (
  id              VARCHAR(36)  NOT NULL PRIMARY KEY,
  order_id        VARCHAR(36)  NOT NULL UNIQUE,
  customer        VARCHAR(255) NOT NULL,
  status          VARCHAR(32)  NOT NULL,
  address_line    VARCHAR(255) NULL,
  postal_code     VARCHAR(16)  NULL,
  city            VARCHAR(128) NULL,
  tracking_number VARCHAR(64)  NULL
);

-- A schema where MySQL has a second database: Postgres cannot query across databases,
-- and `audit.order_events` then reads the same on both engines.
CREATE SCHEMA audit;

CREATE TABLE audit.order_events (
  order_id  VARCHAR(36)  NOT NULL,
  event     VARCHAR(32)  NOT NULL
);
