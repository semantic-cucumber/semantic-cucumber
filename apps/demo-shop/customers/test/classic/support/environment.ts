// Defaults match the host ports of apps/demo-shop/docker-compose.yml.
export const environment = {
  customersUrl: process.env['CUSTOMERS_URL'] ?? 'http://localhost:3004',
  databaseUrl: process.env['DATABASE_URL'] ?? 'mysql://root:root@localhost:3307/shop',
  kafkaBrokers: (process.env['KAFKA_BROKERS'] ?? 'localhost:9095').split(','),
  customersTopic: process.env['CUSTOMERS_TOPIC'] ?? 'shop.customers',
  authSecret: process.env['AUTH_SECRET'] ?? 'demo-shop-secret',
};
