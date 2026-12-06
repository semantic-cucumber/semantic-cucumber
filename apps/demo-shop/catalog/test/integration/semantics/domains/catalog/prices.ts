/** A price as a phrase writes it (12.90) in the cents the catalogue keeps (1290). */
export function centsOf(price: number): number {
  return Math.round(price * 100);
}
