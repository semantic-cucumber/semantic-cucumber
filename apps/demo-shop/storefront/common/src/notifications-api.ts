import { callApi, type ApiResult } from './api';

const NOTIFICATIONS = '/api/notifications';

export interface StockAlertRequest {
  readonly sku: string;
  readonly email: string;
  /** The customer also wants to hear of the deals in the product's category. */
  readonly categoryDeals: boolean;
}

/** A visitor may ask, without a session: notifications mails them once the product is back, then forgets the alert. */
export function createStockAlert(token: string | null, alert: StockAlertRequest): Promise<ApiResult<{ id: string }>> {
  return callApi({ method: 'POST', path: `${NOTIFICATIONS}/stock-alerts`, body: alert, token });
}

export function cancelStockAlert(token: string | null, alertId: string): Promise<ApiResult<undefined>> {
  return callApi({ method: 'DELETE', path: `${NOTIFICATIONS}/stock-alerts/${encodeURIComponent(alertId)}`, token });
}

/** Enough to catch a typo before anything is sent; notifications has the last word. */
export function isEmailAddress(text: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim());
}
