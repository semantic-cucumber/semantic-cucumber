import type { BenchRequest, BenchResponse } from './routes.ts';

// A save that reloads the whole document, as a classic form or an identity provider's return does; the toast
// arrives after the reload, on a document the library did not open (119 · L1).
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Reload bench</title></head><body>
<main>
  <form action="/notes" method="get">
    <input type="hidden" name="saved" value="1">
  </form>
  <p class="unsaved">Notes not saved yet</p>
  <div class="toasts"></div>
</main>
<script>
  // A slow page shows its button late: a gesture must wait longer than Cucumber's 5 s (119 · L7).
  const delay = new URLSearchParams(location.search).get('slow') === '1' ? 7000 : 0;
  if (new URLSearchParams(location.search).get('full') === '1') {
    const full = document.createElement('input');
    Object.assign(full, { type: 'hidden', name: 'full', value: '1' });
    document.querySelector('form').append(full);
  }
  setTimeout(() => {
    const save = document.createElement('button');
    save.type = 'submit';
    save.textContent = 'Save';
    document.querySelector('form').append(save);
  }, delay);
  if (new URLSearchParams(location.search).get('saved') === '1') {
    document.querySelector('.unsaved').remove();
    setTimeout(() => {
      const toast = document.createElement('p');
      toast.className = 'toast';
      toast.textContent = new URLSearchParams(location.search).get('full') === '1' ? 'The notebook is full' : 'Saved';
      document.querySelector('.toasts').append(toast);
    }, 300);
  }
</script>
</body></html>`;

/** The page, or undefined for a request that is not its. */
export function answerReloadApp(request: BenchRequest): BenchResponse | undefined {
  if (`${request.method} ${request.url.pathname}` !== 'GET /notes') return undefined;
  return { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: PAGE };
}
