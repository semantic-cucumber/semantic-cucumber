export const environment = {
  shopApiUrl: process.env.SHOP_API_URL ?? 'http://localhost:3000',
  wiremockUrl: process.env.WIREMOCK_URL ?? 'http://localhost:8080',
  authSecret: process.env.AUTH_SECRET ?? 'demo-shop-secret',
  database: {
    host: process.env.SHOP_DB_HOST ?? 'localhost',
    port: Number(process.env.SHOP_DB_PORT ?? '3306'),
    user: process.env.SHOP_DB_USER ?? 'root',
    database: process.env.SHOP_DB_NAME ?? 'shop',
  },
};
