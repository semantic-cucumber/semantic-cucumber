/** The phrases write euros, the services carry cents. */
export function centsOf(euros: string): number {
  return Math.round(Number(euros) * 100);
}
