import type { CatalogGateway } from './place-order.ts';

export class HttpCatalogGateway implements CatalogGateway {
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  // A 404 is an answer — the product is not sold — where any other failure means the catalogue could not answer.
  async priceOf(sku: string): Promise<number | undefined> {
    const response = await fetch(`${this.baseUrl}/products/${encodeURIComponent(sku)}`);
    if (response.status === 404) return undefined;
    if (!response.ok) throw new Error(`catalog could not give the product: HTTP ${response.status}`);

    const { price } = (await response.json()) as { price: number };
    return price;
  }
}
