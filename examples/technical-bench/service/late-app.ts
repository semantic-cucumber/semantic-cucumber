import type { BenchRequest, BenchResponse } from './routes.ts';

const SEEN_AFTER_MS = 1000;
const STAMPED_AFTER_MS = 600;

// A page that keeps writing after it loaded: it notes it was seen and shows so once a slow call answers, well after the
// browser said the page was there, and stamps itself on a gesture, after another slow call.
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Late bench</title></head><body>
<main>
  <button id="stamp" type="button">Stamp the page</button>
  <p data-testid="stamped"></p>
  <p data-testid="receipt" hidden>Receipt kept</p>
  <p data-testid="stamp-error" hidden>The stamp could not be saved</p>
  <p data-testid="seen" hidden>Seen</p>
</main>
<script>
  fetch('/late/seen').then(() => {
    sessionStorage.setItem('bench.seen', 'late page');
    document.querySelector('[data-testid="seen"]').hidden = false;
  });
  document.getElementById('stamp').addEventListener('click', async () => {
    await fetch('/late/stamp', { method: 'POST' });
    sessionStorage.setItem('bench.stamp', 'stamped');
    document.querySelector('[data-testid="stamped"]').textContent = 'Stamped';
    document.querySelector('[data-testid="receipt"]').hidden = false;
  });
</script>
</body></html>`;

function answeredAfter(delayMs: number): Promise<BenchResponse> {
  return new Promise((resolve) => setTimeout(() => resolve({ status: 204 }), delayMs));
}

/** The page and its two slow calls, or undefined for a request that is not its. */
export function answerLateApp(request: BenchRequest): BenchResponse | Promise<BenchResponse> | undefined {
  switch (`${request.method} ${request.url.pathname}`) {
    case 'GET /late':
      return { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: PAGE };
    case 'GET /late/seen':
      return answeredAfter(SEEN_AFTER_MS);
    case 'POST /late/stamp':
      return answeredAfter(STAMPED_AFTER_MS);
    default:
      return undefined;
  }
}
