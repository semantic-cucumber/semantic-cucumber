import { cookieValue } from './session';

const DELIVERY_OFFER_COOKIE = 'delivery-offer';
const CLOSED = 'closed';
const A_YEAR_IN_SECONDS = 365 * 24 * 60 * 60;

/** A visitor who closed the banner does not want it back, from one visit to the next. */
export function deliveryOfferClosed(cookies: string): boolean {
  return cookieValue(cookies, DELIVERY_OFFER_COOKIE) === CLOSED;
}

export function deliveryOfferClosedCookie(): string {
  return `${DELIVERY_OFFER_COOKIE}=${CLOSED}; path=/; max-age=${A_YEAR_IN_SECONDS}`;
}
