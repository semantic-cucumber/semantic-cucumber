import { randomUUID } from 'node:crypto';

import { createClient } from 'redis';

import { startJsonServer } from '../../shared/src/json-http-server.ts';
import { requiredEnv } from '../../shared/src/required-env.ts';
import { HttpMailer } from './http-mailer.ts';
import { connectEventFeed } from './event-feed-factory.ts';
import { LiveAudience, liveNewsOf } from './live-channel.ts';
import { liveEvents, openLiveChannel, openLiveSocketIo } from './live-server.ts';
import { notifyCustomer } from './notify-customer.ts';
import { RedisNotificationLedger } from './redis-notification-ledger.ts';
import { RedisStockAlertStore } from './redis-stock-alert-store.ts';
import { routeRequest } from './routes.ts';
import { mailAlertsOn, replenishedSkuOf } from './stock-alerts.ts';

const mailer = new HttpMailer(requiredEnv('MAIL_API_URL'));
const redis = createClient({ url: requiredEnv('REDIS_URL') });
const ledger = new RedisNotificationLedger(redis);
const alerts = new RedisStockAlertStore(redis);

let consuming = false;
const port = Number(process.env['PORT'] ?? 3003);
const audience = new LiveAudience();
const server = startJsonServer(
  port,
  (request) => routeRequest(request, { isConsuming: () => consuming, alerts, newAlertId: randomUUID }),
  liveEvents(audience, requiredEnv('AUTH_SECRET')),
);
openLiveChannel(server, audience, requiredEnv('AUTH_SECRET'));
openLiveSocketIo(server, audience, requiredEnv('AUTH_SECRET'));

await redis.connect();
const feed = await connectEventFeed(requiredEnv('BROKER_URL'), [requiredEnv('INVENTORY_TOPIC'), requiredEnv('CUSTOMERS_TOPIC'), requiredEnv('SHIPPING_TOPIC')]);
await feed.start(async (message) => {
  const replenished = replenishedSkuOf(message);
  if (replenished !== undefined) {
    const mailed = await mailAlertsOn(replenished, alerts, mailer);
    if (mailed.length > 0) console.log(`back-in-stock mail sent to ${mailed.length} customer(s) for ${replenished}`);
    return;
  }
  const news = liveNewsOf(message);
  if (news !== undefined) audience.tell(news);
  const mail = await notifyCustomer(message, mailer, ledger);
  if (mail !== undefined) console.log(`mail ${mail.template} sent to ${mail.to}`);
});
consuming = true;
console.log(`notifications listening on ${port}`);
