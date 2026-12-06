/** Without network the cart stays, as the browser keeps it; the order would go nowhere. */
export const OFFLINE_NOTICE = 'You are offline: your cart is kept, checking out waits for the network.';

export function canCheckOut(lineCount: number, online: boolean): boolean {
  return lineCount > 0 && online;
}
