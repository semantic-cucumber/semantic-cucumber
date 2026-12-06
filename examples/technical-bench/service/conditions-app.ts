import type { BenchRequest, BenchResponse } from './routes.ts';

// What a front reads of the browser it runs in, which no test measures: the time, the network, the screen, a
// permission (156 · 3). The network is shown live, as an app's offline banner is.
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Conditions bench</title></head><body>
<main>
  <p data-testid="now"></p>
  <p data-testid="network"></p>
  <p data-testid="width"></p>
  <p data-testid="geolocation"></p>
</main>
<script>
  const shown = (id, text) => { document.querySelector('[data-testid="' + id + '"]').textContent = text; };
  shown('now', new Date().toISOString());
  shown('width', String(innerWidth));
  const network = () => shown('network', navigator.onLine ? 'online' : 'offline');
  network();
  addEventListener('online', network);
  addEventListener('offline', network);
  navigator.permissions.query({ name: 'geolocation' }).then((permission) => shown('geolocation', permission.state));
</script>
</body></html>`;

/** The page, or undefined for a request that is not its. */
export function answerConditionsApp(request: BenchRequest): BenchResponse | undefined {
  if (`${request.method} ${request.url.pathname}` !== 'GET /conditions') return undefined;
  return { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: PAGE };
}
