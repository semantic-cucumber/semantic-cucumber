import { describe, expect, it } from 'vitest';

import { routeRequest, type NotificationsDependencies } from '../../src/routes.ts';
import type { StockAlert, StockAlertStore } from '../../src/stock-alerts.ts';

const health = { method: 'GET', path: '/health', body: undefined };

class InMemoryAlerts implements StockAlertStore {
  readonly alerts = new Map<string, StockAlert>();

  async add(alert: StockAlert): Promise<void> {
    this.alerts.set(alert.id, alert);
  }

  async remove(alertId: string): Promise<boolean> {
    return this.alerts.delete(alertId);
  }

  async alertsOn(sku: string): Promise<StockAlert[]> {
    return [...this.alerts.values()].filter((alert) => alert.sku === sku);
  }
}

function notifications(consuming = true): NotificationsDependencies & { alerts: InMemoryAlerts } {
  return { isConsuming: () => consuming, alerts: new InMemoryAlerts(), newAlertId: () => 'al-1' };
}

describe('the notifications HTTP routes', () => {
  it('reports healthy once the consumer has joined its group', async () => {
    expect((await routeRequest(health, notifications())).status).toBe(200);
  });

  it('reports starting while the consumer has not joined its group yet', async () => {
    expect((await routeRequest(health, notifications(false))).status).toBe(503);
  });

  it('answers 404 to an unknown route', async () => {
    expect((await routeRequest({ method: 'GET', path: '/mails', body: undefined }, notifications())).status).toBe(404);
  });
});

describe('the stock alerts', () => {
  it('records the alert of a visitor, who needs no session, and gives its id', async () => {
    const dependencies = notifications();
    const response = await routeRequest({ method: 'POST', path: '/stock-alerts', body: { sku: 'mug-red', email: 'bob@demo-shop.test', categoryDeals: true } }, dependencies);

    expect(response).toEqual({ status: 201, body: { id: 'al-1' } });
    expect(dependencies.alerts.alerts.get('al-1')).toEqual({ id: 'al-1', sku: 'mug-red', email: 'bob@demo-shop.test', categoryDeals: true });
  });

  it('answers 400 to an alert without an e-mail address', async () => {
    expect((await routeRequest({ method: 'POST', path: '/stock-alerts', body: { sku: 'mug-red' } }, notifications())).status).toBe(400);
  });

  it('takes an alert back by its id, and answers 404 for one it does not hold', async () => {
    const dependencies = notifications();
    await dependencies.alerts.add({ id: 'al-7', sku: 'mug-red', email: 'bob@demo-shop.test', categoryDeals: false });

    expect(await routeRequest({ method: 'DELETE', path: '/stock-alerts/al-7', body: undefined }, dependencies)).toEqual({ status: 204, body: undefined });
    expect((await routeRequest({ method: 'DELETE', path: '/stock-alerts/al-7', body: undefined }, dependencies)).status).toBe(404);
  });
});
