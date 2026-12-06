// The secret the stack signs its tokens with (docker-compose.yml, `x-auth-secret`).
export const AUTH_SECRET = process.env['AUTH_SECRET'] ?? 'demo-shop-secret';
