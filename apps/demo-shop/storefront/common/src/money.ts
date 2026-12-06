/** A price in cents, as the services carry it, written for a customer: never through a float. */
export function formatPrice(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const absolute = Math.abs(Math.trunc(cents));
  return `${sign}€${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, '0')}`;
}
