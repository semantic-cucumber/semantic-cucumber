import type { InventoryGateway, Order, ReservationOutcome } from './place-order.ts';
import type { StockRelease } from './routes.ts';

export class HttpInventoryGateway implements InventoryGateway, StockRelease {
  private readonly baseUrl: string;
  private readonly serviceToken: string;

  constructor(baseUrl: string, serviceToken: string) {
    this.baseUrl = baseUrl;
    this.serviceToken = serviceToken;
  }

  async reserve(order: Order): Promise<ReservationOutcome> {
    const response = await fetch(`${this.baseUrl}/reservations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.serviceToken}` },
      body: JSON.stringify({ orderId: order.id, customer: order.customer, sku: order.sku, quantity: order.quantity }),
    });
    if (!response.ok) throw new Error(`inventory refused the reservation: HTTP ${response.status}`);

    const { outcome } = (await response.json()) as { outcome: ReservationOutcome };
    return outcome;
  }

  async release(order: Order): Promise<void> {
    const response = await fetch(`${this.baseUrl}/releases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.serviceToken}` },
      body: JSON.stringify({ orderId: order.id, sku: order.sku, quantity: order.quantity }),
    });
    if (!response.ok) throw new Error(`inventory refused to release the stock: HTTP ${response.status}`);
  }
}
