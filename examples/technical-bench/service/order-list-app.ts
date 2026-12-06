import type { BenchRequest, BenchResponse } from './routes.ts';

// The dialogs are worded apart from those of /dialogs, so that each is read as its own page's.
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Order list</title></head><body>
<main>
  <ul><li class="order"><span class="number">O-1001</span><button type="button">Cancel</button></li></ul>
  <ul role="listbox" aria-label="Carriers"><li role="option">Standard</li><li role="option">Express</li><li role="option">Pickup point</li></ul>
  <input role="combobox" aria-label="City" aria-controls="cities"><ul role="listbox" id="cities"><li role="option">Paris</li><li role="option">Lyon</li></ul>
  <ul role="listbox"><li role="option">Morning</li><li role="option">Evening</li></ul>
  <div role="dialog" aria-label="Filters"><p>Only the late orders</p><button type="button">Cancel</button></div>
  <div role="dialog" aria-label="Archive this order?" data-testid="archive-dialog">
    <button type="button" data-testid="confirm">Yes, archive it</button>
    <button type="button">Not now</button>
  </div>
</main>
</body></html>`;

/** The page, or undefined for a request that is not its. */
export function answerOrderListApp(request: BenchRequest): BenchResponse | undefined {
  if (`${request.method} ${request.url.pathname}` !== 'GET /order-list') return undefined;
  return { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: PAGE };
}
