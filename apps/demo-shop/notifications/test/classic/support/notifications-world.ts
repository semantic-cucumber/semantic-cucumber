import { setWorldConstructor, World, type IWorldOptions } from '@cucumber/cucumber';

import { environment } from './environment';
import type { CacheEntry } from './redis-cache';
import { STOCK_ALERT_KEYS, testInfrastructure } from './test-infrastructure';

export type NotificationsResponse = { status: number; body: unknown };

// The suite's only actor is the visitor, who asks for stock alerts without signing in.
export class NotificationsWorld extends World {
  private lastResponse?: NotificationsResponse;
  private alertsBefore?: CacheEntry[];

  constructor(options: IWorldOptions) {
    super(options);
  }

  // The alerts are read just before the When: what the scenario's Given wrote is not an effect of it.
  async requestAsVisitor(method: string, path: string, body?: unknown): Promise<void> {
    await this.rememberAlerts();
    const response = await fetch(`${environment.notificationsUrl}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    this.lastResponse = { status: response.status, body: text === '' ? undefined : JSON.parse(text) };
  }

  async publish(topic: string, type: string, payload: Record<string, unknown>): Promise<void> {
    await this.rememberAlerts();
    await testInfrastructure().publisher.publish(topic, String(payload['orderId'] ?? payload['sku'] ?? payload['customerId']), { type, payload });
  }

  response(): NotificationsResponse {
    if (this.lastResponse === undefined) throw new Error('No request was sent to notifications.');
    return this.lastResponse;
  }

  alertsBeforeWhen(): CacheEntry[] {
    if (this.alertsBefore === undefined) throw new Error('The scenario has no When.');
    return this.alertsBefore;
  }

  private async rememberAlerts(): Promise<void> {
    this.alertsBefore = await testInfrastructure().cache.entries(STOCK_ALERT_KEYS);
  }
}

setWorldConstructor(NotificationsWorld);
