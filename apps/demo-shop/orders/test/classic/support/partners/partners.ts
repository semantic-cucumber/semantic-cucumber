import type { RecordedRequest, WireMockClient } from './wiremock-client.ts';

const PRODUCTS_PATH = '/products/.*';
const RESERVATIONS_PATH = '/reservations';
const RELEASES_PATH = '/releases';
const REFUNDS_PATH = '/refunds';

/** The catalogue, inventory and the payment provider as orders sees them, played and observed through WireMock. */
export class Partners {
  private readonly wireMock: WireMockClient;

  constructor(wireMock: WireMockClient) {
    this.wireMock = wireMock;
  }

  reset(): Promise<void> {
    return this.wireMock.reset();
  }

  catalogSells(sku: string, priceInCents: number): Promise<void> {
    return this.wireMock.stub('GET', productPathOf(sku), { status: 200, jsonBody: { sku, price: priceInCents } });
  }

  catalogDoesNotSell(sku: string): Promise<void> {
    return this.wireMock.stub('GET', productPathOf(sku), { status: 404, jsonBody: { error: `No product ${sku}.` } });
  }

  catalogIsUnavailable(): Promise<void> {
    return this.wireMock.stub('GET', PRODUCTS_PATH, { status: 503 });
  }

  inventoryAnswersReservations(outcome: 'RESERVED' | 'SHORTAGE'): Promise<void> {
    return this.wireMock.stub('POST', RESERVATIONS_PATH, { status: 200, jsonBody: { outcome } });
  }

  inventoryIsUnavailable(): Promise<void> {
    return this.wireMock.stub('POST', RESERVATIONS_PATH, { status: 503 });
  }

  inventoryReleasesStock(): Promise<void> {
    return this.wireMock.stub('POST', RELEASES_PATH, { status: 200, jsonBody: { released: true } });
  }

  inventoryCannotReleaseStock(): Promise<void> {
    return this.wireMock.stub('POST', RELEASES_PATH, { status: 503 });
  }

  paymentProviderRefunds(): Promise<void> {
    return this.wireMock.stub('POST', REFUNDS_PATH, { status: 200, jsonBody: { refunded: true } });
  }

  paymentProviderIsUnavailable(): Promise<void> {
    return this.wireMock.stub('POST', REFUNDS_PATH, { status: 503 });
  }

  reservationRequests(): Promise<RecordedRequest[]> {
    return this.requestsTo('POST', RESERVATIONS_PATH);
  }

  releaseRequests(): Promise<RecordedRequest[]> {
    return this.requestsTo('POST', RELEASES_PATH);
  }

  refundRequests(): Promise<RecordedRequest[]> {
    return this.requestsTo('POST', REFUNDS_PATH);
  }

  async inventoryRequests(): Promise<RecordedRequest[]> {
    const requests = await this.wireMock.recordedRequests();
    return requests.filter(({ path }) => path === RESERVATIONS_PATH || path === RELEASES_PATH);
  }

  private async requestsTo(method: string, path: string): Promise<RecordedRequest[]> {
    const requests = await this.wireMock.recordedRequests();
    return requests.filter((request) => request.method === method && request.path === path);
  }
}

function productPathOf(sku: string): string {
  return `/products/${sku.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`;
}
