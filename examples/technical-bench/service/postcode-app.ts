import type { BenchRequest, BenchResponse } from './routes.ts';
import { POSTCODE_PAGE } from './postcode-page.ts';

/** The page, or undefined for a request that is not its own. */
export function answerPostcodeApp(request: BenchRequest): BenchResponse | undefined {
  if (`${request.method} ${request.url.pathname}` !== 'GET /postcode') return undefined;
  return { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: POSTCODE_PAGE };
}
