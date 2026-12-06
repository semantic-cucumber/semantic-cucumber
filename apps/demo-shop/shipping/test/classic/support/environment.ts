// Defaults match the host ports and the TI topics of apps/demo-shop/docker-compose.yml.
export const environment = {
  shippingUrl: process.env['SHIPPING_URL'] ?? 'http://localhost:3006',
  databaseUrl: process.env['DATABASE_URL'] ?? 'mysql://root:root@localhost:3307/shop',
  wireMockUrl: process.env['PARTNERS_URL'] ?? 'http://localhost:9091',
  kafkaBrokers: (process.env['KAFKA_BROKERS'] ?? 'localhost:9095').split(','),
  inventoryTopic: 'shipping-ti.inventory',
  ordersTopic: 'shipping-ti.orders',
  shippingTopic: 'shipping-ti.shipping',
  authSecret: process.env['AUTH_SECRET'] ?? 'demo-shop-secret',
  carrierWebhookToken: process.env['CARRIER_WEBHOOK_TOKEN'] ?? 'demo-carrier-token',
};
