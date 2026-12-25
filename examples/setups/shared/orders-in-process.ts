import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { KafkaContainer } from '@testcontainers/kafka';
import { GenericContainer, Wait } from 'testcontainers';

export interface OrdersDependencies {
  readonly databaseUrl: string;
  readonly brokerUrl: string;
  readonly partnersUrl: string;
}

const demoShop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../apps/demo-shop');
const ORDERS_TOPIC = 'shop.orders';
const ORDERS_PORT = 3011;

/** MySQL, Kafka and WireMock, each on a port Docker picks: their addresses exist only once they run. */
export async function startOrdersDependencies(): Promise<OrdersDependencies> {
  const [mysql, kafka, partners] = await Promise.all([
    new GenericContainer('mysql:8')
      .withEnvironment({ MYSQL_ROOT_PASSWORD: 'root', MYSQL_DATABASE: 'shop' })
      .withCopyFilesToContainer([{ source: path.join(demoShop, 'mysql/init.sql'), target: '/docker-entrypoint-initdb.d/init.sql' }])
      .withExposedPorts(3306)
      // The entrypoint's temporary server answers before the schema exists: wait for a table of init.sql. Over TCP, so that
      // MySQL keeps the password in its cache: mysql2 signs in without TLS only then.
      .withHealthCheck({ test: ['CMD', 'mysql', '-h', '127.0.0.1', '-uroot', '-proot', '-e', 'SELECT 1 FROM shop.stock'], interval: 2_000, retries: 60 })
      .withWaitStrategy(Wait.forHealthCheck())
      .start(),
    // 7.9.0 is declared ready, then stops: Testcontainers 12.2 advertises it 0.0.0.0, which that broker refuses.
    new KafkaContainer('confluentinc/cp-kafka:7.5.0').withKraft().start(),
    new GenericContainer('wiremock/wiremock:3.13.2').withExposedPorts(8080).withWaitStrategy(Wait.forHttp('/__admin/health', 8080)).start(),
  ]);
  // A consumer racing the topic's auto-creation can miss its first partition assignment, and with it the first event.
  await kafka.exec(['kafka-topics', '--bootstrap-server', 'localhost:9092', '--create', '--if-not-exists', '--topic', ORDERS_TOPIC]);
  return {
    databaseUrl: `mysql://root:root@${mysql.getHost()}:${mysql.getMappedPort(3306)}/shop`,
    brokerUrl: `kafka://${kafka.getHost()}:${kafka.getMappedPort(9093)}`,
    partnersUrl: `http://${partners.getHost()}:${partners.getMappedPort(8080)}`,
  };
}

/** Starts orders inside the test process, wired to its dependencies; gives where it listens. */
export async function startOrders(dependencies: OrdersDependencies): Promise<string> {
  Object.assign(process.env, {
    PORT: String(ORDERS_PORT),
    AUTH_SECRET: process.env['AUTH_SECRET'] ?? 'demo-shop-secret',
    DATABASE_URL: dependencies.databaseUrl,
    BROKER_URL: dependencies.brokerUrl,
    ORDERS_TOPIC,
    CATALOG_URL: dependencies.partnersUrl,
    INVENTORY_URL: dependencies.partnersUrl,
    // The mount point of semantic-cucumber.json, built here: WireMock's port is random, so no seenByApp can name it.
    PAYMENTS_URL: `${dependencies.partnersUrl}/payments`,
  });
  await import(path.join(demoShop, 'orders/src/main.ts'));
  return `http://localhost:${ORDERS_PORT}`;
}
