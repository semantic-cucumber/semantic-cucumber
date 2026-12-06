import type { Mailer } from './notify-customer.ts';

/** Someone who asked to hear when a product comes back. */
export interface StockAlert {
  readonly id: string;
  readonly sku: string;
  readonly email: string;
  /** They also want to hear of the deals in the product's category. */
  readonly categoryDeals: boolean;
}

export interface StockAlertStore {
  add(alert: StockAlert): Promise<void>;
  /** False when there was no such alert. */
  remove(alertId: string): Promise<boolean>;
  alertsOn(sku: string): Promise<StockAlert[]>;
}

export type ParsedStockAlert = { readonly sku: string; readonly email: string; readonly categoryDeals: boolean } | { readonly error: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseStockAlert(body: unknown): ParsedStockAlert {
  if (typeof body !== 'object' || body === null) return { error: 'The alert must be a JSON object.' };
  const { sku, email, categoryDeals = false } = body as Record<string, unknown>;
  if (typeof sku !== 'string' || sku === '') return { error: 'sku is required.' };
  if (typeof email !== 'string' || !EMAIL.test(email.trim())) return { error: 'email must be an e-mail address.' };
  if (typeof categoryDeals !== 'boolean') return { error: 'categoryDeals must be true or false.' };
  return { sku, email: email.trim(), categoryDeals };
}

/**
 * Mails everyone waiting for the product, then forgets their alert: a redelivered announcement finds none left.
 * An alert whose mail fails stays, and is mailed on the next announcement.
 */
export async function mailAlertsOn(sku: string, alerts: StockAlertStore, mailer: Mailer): Promise<StockAlert[]> {
  const waiting = await alerts.alertsOn(sku);
  for (const alert of waiting) {
    await mailer.send({ to: alert.email, template: 'back-in-stock', variables: { sku } });
    await alerts.remove(alert.id);
  }
  return waiting;
}

/** The product an announcement says is back in stock, if it is one. */
export function replenishedSkuOf(message: string): string | undefined {
  let event: unknown;
  try {
    event = JSON.parse(message);
  } catch {
    return undefined;
  }
  const { type, payload } = (event ?? {}) as { type?: unknown; payload?: { sku?: unknown } };
  return type === 'StockReplenished' && typeof payload?.sku === 'string' ? payload.sku : undefined;
}
