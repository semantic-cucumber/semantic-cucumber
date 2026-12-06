-- One database for the business tables: each still belongs to exactly one service
-- (orders → orders, stock → inventory, customers → customers and customer_addresses).
CREATE TABLE orders (
  id        VARCHAR(36)  NOT NULL PRIMARY KEY,
  customer  VARCHAR(255) NOT NULL,
  sku       VARCHAR(64)  NOT NULL,
  quantity  INT          NOT NULL,
  status    VARCHAR(32)  NOT NULL,
  -- In cents, as the catalogue sold it when the order was placed.
  unit_price INT         NOT NULL DEFAULT 0,
  -- A word, not a boolean: MySQL would read it back as 0/1 and Postgres as false/true.
  visibility VARCHAR(16) NOT NULL DEFAULT 'SHOWN',
  packaging VARCHAR(16) NOT NULL DEFAULT 'PLAIN',
  -- The key a client sends with an order, to get it back rather than place it twice.
  idempotency_key VARCHAR(64) NULL,
  placed_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);

CREATE TABLE stock (
  sku       VARCHAR(64)  NOT NULL PRIMARY KEY,
  available INT          NOT NULL,
  -- A day as text (YYYY-MM-DD): MySQL and Postgres would read a DATE back each their own way.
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
  failed_logins INT          NOT NULL DEFAULT 0,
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

-- orders also keeps an audit trail in a base of its own, on the same server: the case
-- an observation reaches by a qualified name (`audit.order_events`).
CREATE DATABASE audit;

CREATE TABLE audit.order_events (
  order_id  VARCHAR(36)  NOT NULL,
  event     VARCHAR(32)  NOT NULL
);
