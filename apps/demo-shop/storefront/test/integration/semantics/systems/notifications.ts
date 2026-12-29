import { Operation, Systems, pushMessage } from '@semantic-cucumber/system';

const createStockAlert = Operation.command({
  description: 'Ask to be told when a product is back in stock',
  match: { method: 'POST', path: '/stock-alerts' },
});

const cancelStockAlert = Operation.command({
  description: 'Cancel a back-in-stock alert',
  match: { method: 'DELETE', path: '/stock-alerts/:alertId' },
});

export const notifications = Systems.ExternalApi.create({ name: 'notifications', operations: { createStockAlert, cancelStockAlert } });

// What the page sends notifications on its live channel: an order it no longer wants news of.
export const live = Systems.PushChannel.create({ name: 'live', messages: { mute: pushMessage<{ readonly orderId: string }>('mute') } });
