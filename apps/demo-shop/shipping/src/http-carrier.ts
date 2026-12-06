import { DestinationNotServedError, type Carrier, type Shipment } from './shipment.ts';

export class HttpCarrier implements Carrier {
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  async createLabel(shipment: Shipment): Promise<string> {
    const response = await fetch(`${this.baseUrl}/labels`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference: shipment.orderId, address: shipment.address }),
    });
    if (response.status === 404) throw new DestinationNotServedError(shipment.address?.city ?? 'its address');
    if (!response.ok) throw new Error(`the carrier refused the label: HTTP ${response.status}`);

    const { trackingNumber } = (await response.json()) as { trackingNumber: string };
    return trackingNumber;
  }
}
