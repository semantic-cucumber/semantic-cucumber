// Defaults match the host ports and the TI topics of apps/demo-shop/docker-compose.yml.
export const environment = {
  notificationsUrl: process.env['NOTIFICATIONS_URL'] ?? 'http://localhost:3003',
  redisUrl: process.env['REDIS_URL'] ?? 'redis://localhost:6380',
  wireMockUrl: process.env['PARTNERS_URL'] ?? 'http://localhost:9091',
  kafkaBrokers: (process.env['KAFKA_BROKERS'] ?? 'localhost:9095').split(','),
  inventoryTopic: 'notifications-ti.inventory',
  customersTopic: 'notifications-ti.customers',
  shippingTopic: 'notifications-ti.shipping',
  liveUrl: process.env['NOTIFICATIONS_LIVE_URL'] ?? 'ws://localhost:3003/live',
  // The customer whose live channel the suite keeps open: their parcels' news reaches it, nobody else's.
  liveCustomer: 'grace@demo-shop.test',
  authSecret: process.env['AUTH_SECRET'] ?? 'demo-shop-secret',
};
