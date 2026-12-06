// The service and the catalogue count in cents; the features speak in currency units.
export function toCents(amount: number): number {
  return Math.round(amount * 100);
}
