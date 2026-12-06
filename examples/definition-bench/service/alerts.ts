import amqp, { type ConfirmChannel } from 'amqplib';

export type Alert = { readonly id: string };

/** What the service publishes on RabbitMQ: a topic exchange, the routing key naming the topic, as the library observes it. */
export class Alerts {
  private channel: ConfirmChannel | undefined;
  private readonly url: string;
  private readonly exchange: string;

  constructor(url: string, exchange: string) {
    this.url = url;
    this.exchange = exchange;
  }

  async connect(): Promise<void> {
    const connection = await amqp.connect(this.url);
    this.channel = await connection.createConfirmChannel();
    await this.channel.assertExchange(this.exchange, 'topic', { durable: true });
  }

  async publish(alert: Alert): Promise<void> {
    const channel = this.channel;
    if (channel === undefined) throw new Error('The alerts are published once connected.');
    channel.publish(this.exchange, 'alerts', Buffer.from(JSON.stringify(alert)), { contentType: 'application/json' });
    await channel.waitForConfirms();
  }
}
