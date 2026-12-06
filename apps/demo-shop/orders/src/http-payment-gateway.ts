import type { PaymentGateway } from './routes.ts';

export class HttpPaymentGateway implements PaymentGateway {
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  async refund(orderId: string): Promise<void> {
    const response = await fetch(`${this.baseUrl}/refunds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId }),
    });
    if (!response.ok) throw new Error(`the payment provider refused the refund: HTTP ${response.status}`);
  }
}
