// Defaults match the host ports of apps/demo-shop/docker-compose.yml.
export const environment = {
  inventoryUrl: process.env['INVENTORY_URL'] ?? 'http://localhost:3002',
  databaseUrl: process.env['DATABASE_URL'] ?? 'mysql://root:root@localhost:3307/shop',
  kafkaBrokers: (process.env['KAFKA_BROKERS'] ?? 'localhost:9095').split(','),
  inventoryTopic: process.env['INVENTORY_TOPIC'] ?? 'shop.inventory',
  authSecret: process.env['AUTH_SECRET'] ?? 'demo-shop-secret',
};
