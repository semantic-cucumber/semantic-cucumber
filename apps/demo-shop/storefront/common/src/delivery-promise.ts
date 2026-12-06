/** The warehouse ships the same day what is ordered before this hour, in the customer's own time. */
const SAME_DAY_SHIPPING_UNTIL_HOUR = 14;
const MINUTES_IN_AN_HOUR = 60;

export function deliveryPromise(now: Date): string {
  const cutOff = new Date(now);
  cutOff.setHours(SAME_DAY_SHIPPING_UNTIL_HOUR, 0, 0, 0);
  const minutesLeft = Math.floor((cutOff.getTime() - now.getTime()) / 60_000);
  if (minutesLeft <= 0) return 'Order now for delivery in 2 days';
  return `Order within ${durationOf(minutesLeft)} for delivery tomorrow`;
}

function durationOf(minutes: number): string {
  const hours = Math.floor(minutes / MINUTES_IN_AN_HOUR);
  const rest = minutes % MINUTES_IN_AN_HOUR;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
