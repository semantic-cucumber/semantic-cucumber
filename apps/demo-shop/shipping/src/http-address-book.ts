import type { AddressBook, DeliveryAddress } from './shipment.ts';

export class HttpAddressBook implements AddressBook {
  private readonly baseUrl: string;
  private readonly serviceToken: string;

  constructor(baseUrl: string, serviceToken: string) {
    this.baseUrl = baseUrl;
    this.serviceToken = serviceToken;
  }

  // A 404 is an answer — the customer has no address — where any other failure means customers could not answer.
  async defaultAddressOf(customer: string): Promise<DeliveryAddress | undefined> {
    const response = await fetch(`${this.baseUrl}/delivery-addresses/${encodeURIComponent(customer)}`, {
      headers: { Authorization: `Bearer ${this.serviceToken}` },
    });
    if (response.status === 404) return undefined;
    if (!response.ok) throw new Error(`customers could not give the address: HTTP ${response.status}`);

    const { line, postalCode, city } = (await response.json()) as DeliveryAddress;
    return { line, postalCode, city };
  }
}
