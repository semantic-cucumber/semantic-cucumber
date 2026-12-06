import type { BenchRequest, BenchResponse } from './routes.ts';

// The same route called at two moments, while the page loads and by a gesture after. The first call is synchronous: the
// load event waits for it, so that it is always seen during the loading.
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Price bench</title></head><body>
<main>
  <button id="refresh" type="button">Refresh</button>
  <p data-testid="price"></p>
</main>
<script>
  const shown = document.querySelector('[data-testid="price"]');
  const opening = new XMLHttpRequest();
  opening.open('GET', '/api/price', false);
  opening.send();
  shown.textContent = JSON.parse(opening.responseText).price;
  document.getElementById('refresh').addEventListener('click', async () => {
    const answer = await fetch('/api/price');
    shown.textContent = 'refreshed ' + (await answer.json()).price;
  });
</script>
</body></html>`;

/** The page and the route it calls, or undefined for a request that is not theirs. */
export function answerPriceApp(request: BenchRequest): BenchResponse | undefined {
  const route = `${request.method} ${request.url.pathname}`;
  if (route === 'GET /price') return { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: PAGE };
  if (route !== 'GET /api/price') return undefined;
  return { status: 200, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ price: '12.90' }) };
}
