import type { BenchRequest, BenchResponse } from './routes.ts';

// Two dialogs whose confirm buttons share one test id: a declaration that looks the button up inside its own dialog
// designates that dialog's button, never the other's.
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Dialogs bench</title></head><body>
<main>
  <div role="dialog" aria-label="Cancel this order?">
    <p>The order will not be shipped.</p>
    <button type="button" data-testid="confirm" id="cancel-order">Yes, cancel it</button>
    <button type="button">Keep it</button>
  </div>
  <div role="dialog" aria-label="Remove this product?">
    <p>The product leaves the cart.</p>
    <button type="button" data-testid="confirm">Yes, remove it</button>
  </div>
  <p data-testid="outcome"></p>
</main>
<script>
  document.getElementById('cancel-order').addEventListener('click', () => {
    document.querySelector('[data-testid="outcome"]').textContent = 'Order cancelled';
  });
</script>
</body></html>`;

/** The page, or undefined for a request that is not its. */
export function answerDialogsApp(request: BenchRequest): BenchResponse | undefined {
  if (`${request.method} ${request.url.pathname}` !== 'GET /dialogs') return undefined;
  return { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: PAGE };
}
