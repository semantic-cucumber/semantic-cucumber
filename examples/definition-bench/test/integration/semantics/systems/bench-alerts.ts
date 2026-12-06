import { Systems, topic } from '@semantic-cucumber/system';

export type Alert = { id: string };

/** What the service publishes on RabbitMQ, the second bus of the suite. */
export const benchAlerts = Systems.MessageBus.create({
  name: 'bus:alerts',
  bus: 'rabbit',
  topics: { alerts: topic<Alert>('alerts') },
});
