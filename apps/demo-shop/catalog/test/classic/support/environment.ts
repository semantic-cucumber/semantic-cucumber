// Defaults match the host ports of apps/demo-shop/docker-compose.yml.
export const environment = {
  catalogUrl: process.env['CATALOG_URL'] ?? 'http://localhost:3005',
  mongoUrl: process.env['MONGO_URL'] ?? 'mongodb://localhost:27018/catalog',
  wireMockUrl: process.env['PARTNERS_URL'] ?? 'http://localhost:9091',
  kafkaBrokers: (process.env['KAFKA_BROKERS'] ?? 'localhost:9095').split(','),
  catalogTopic: process.env['CATALOG_TOPIC'] ?? 'shop.catalog',
  authSecret: process.env['AUTH_SECRET'] ?? 'demo-shop-secret',
};
