import { environment } from './environment';
import type { ShopResponse } from './world';

export async function postOrder(token: string | undefined, sku: string, quantity: number): Promise<ShopResponse> {
  const response = await fetch(`${environment.shopApiUrl}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify({ sku, quantity }),
  });
  const text = await response.text();
  return { status: response.status, body: text === '' ? undefined : JSON.parse(text) };
}
