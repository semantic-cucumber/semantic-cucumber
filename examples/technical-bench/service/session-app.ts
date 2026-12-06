import type { BenchRequest, BenchResponse } from './routes.ts';

// A sign-in that keeps its token where MSAL and oidc-client-ts do: in sessionStorage (111 · F7).
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Session bench</title></head><body>
<main>
  <form id="sign-in">
    <label>Name <input id="name"></label>
    <button type="submit">Sign in</button>
  </form>
  <button id="who-am-i" type="button">Who am I</button>
  <p data-testid="identity"></p>
</main>
<script>
  document.getElementById('sign-in').addEventListener('submit', (event) => {
    event.preventDefault();
    sessionStorage.setItem('bench.token', btoa(document.getElementById('name').value));
  });
  document.getElementById('who-am-i').addEventListener('click', async () => {
    const token = sessionStorage.getItem('bench.token');
    const answer = await fetch('/whoami', { headers: token === null ? {} : { authorization: 'Bearer ' + token } });
    document.querySelector('[data-testid="identity"]').textContent = answer.ok ? (await answer.json()).name : 'nobody';
  });
</script>
</body></html>`;

const BEARER = 'Bearer ';

/** The page and the route it calls, or undefined for a request that is not theirs. */
export function answerSessionApp(request: BenchRequest): BenchResponse | undefined {
  const route = `${request.method} ${request.url.pathname}`;
  if (route === 'GET /app') return { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: PAGE };
  if (route !== 'GET /whoami') return undefined;
  const authorization = request.headers.authorization ?? '';
  if (!authorization.startsWith(BEARER)) return { status: 401 };
  const name = Buffer.from(authorization.slice(BEARER.length), 'base64').toString('utf8');
  return { status: 200, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }) };
}
