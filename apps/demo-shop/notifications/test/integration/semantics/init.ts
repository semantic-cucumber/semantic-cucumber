import { fileURLToPath } from 'node:url';

import { Actors, initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';

import { signToken } from '../../../../shared/src/tokens.ts';
import { LIVE_CUSTOMER } from './systems/live-channel';

const AUTH_SECRET = process.env['AUTH_SECRET'] ?? 'demo-shop-secret';

// Defaults match the host ports of ../../../docker-compose.yml.
const infra = back({ baseUrl: process.env['NOTIFICATIONS_URL'] ?? 'http://localhost:3003' })
  .withBus({
    url: process.env['BROKER_URL'] ?? 'kafka://localhost:9095',
    // The TI topology feeds notifications from its own topic (see docker-compose.yml).
    topicPrefix: 'notifications-ti',
    // The demo-shop envelope: the business data under payload, the event as type.
    messageFactories: { envelope: (messageName, payload) => ({ type: messageName, payload }) },
    // The exchange the bench services publish to, when the stack runs RabbitMQ.
    exchange: 'shop',
    clientId: 'notifications-ti',
  })
  .withExternalApis({
    mockUrl: process.env['PARTNERS_URL'] ?? 'http://localhost:9091',
    baseline: { mappings: fileURLToPath(new URL('../mapping', import.meta.url)) },
  })
  .withCache({ url: process.env['REDIS_URL'] ?? 'redis://localhost:6380' })
  // A browser cannot set a header on a WebSocket: the storefront offers the customer's token as a protocol, after bearer.
  .withPush('websocket', {
    url: process.env['NOTIFICATIONS_LIVE_URL'] ?? 'ws://localhost:3003/live',
    protocols: ['bearer', signToken({ kind: 'customer', sub: LIVE_CUSTOMER }, AUTH_SECRET)],
  });

// A visitor asks for a stock alert without signing in: the only actor of the suite.
initSemantics({ actors: { visitor: Actors.Anonymous }, infra });
