import type { BenchRequest, BenchResponse } from './routes.ts';
import { BOXES_PAGE, FIELDS_PAGE, LISTS_PAGE, RADIOS_PAGE, REMOVALS_PAGE, SIGN_IN_PAGE, STATES_PAGE, WISHLIST_PAGE, ORDERS_PAGE } from './forms-page.ts';

const SCREENS: Readonly<Record<string, string>> = {
  '/forms/radios': RADIOS_PAGE,
  '/forms/lists': LISTS_PAGE,
  '/forms/states': STATES_PAGE,
  '/forms/sign-in': SIGN_IN_PAGE,
  '/forms/boxes': BOXES_PAGE,
  '/forms/fields': FIELDS_PAGE,
  '/forms/removals': REMOVALS_PAGE,
  '/forms/wishlist': WISHLIST_PAGE,
  '/forms/orders': ORDERS_PAGE,
};

/** The screens of form controls, and the session the sign-in posts to; undefined for a request that is not theirs. */
export function answerFormsApp(request: BenchRequest): BenchResponse | undefined {
  if (request.method === 'POST' && request.url.pathname === '/forms/session') {
    const { user } = JSON.parse(request.body.toString('utf8')) as { user: string };
    return { status: 200, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user }) };
  }
  const screen = request.method === 'GET' ? SCREENS[request.url.pathname] : undefined;
  if (screen === undefined) return undefined;
  return { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: screen };
}
