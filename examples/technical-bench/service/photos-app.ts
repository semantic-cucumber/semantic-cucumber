import type { BenchRequest, BenchResponse } from './routes.ts';

// A front that shows a protected photo: it downloads it by fetch, as a token in a header requires, and shows it
// through a blob address the page makes. Its photo API is never this service: the suite answers it from the browser.
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Photos bench</title></head><body>
<main>
  <img data-testid="photo" alt="The photo of the day">
  <p data-testid="photo-width"></p>
</main>
<script>
  fetch('/api/photos/7').then(async (response) => {
    if (!response.ok) {
      document.querySelector('[data-testid="photo-width"]').textContent = 'unavailable';
      return;
    }
    const photo = document.querySelector('[data-testid="photo"]');
    photo.addEventListener('load', () => {
      document.querySelector('[data-testid="photo-width"]').textContent = String(photo.naturalWidth);
    });
    photo.src = URL.createObjectURL(await response.blob());
  });
</script>
</body></html>`;

/** The page, or undefined for a request that is not its. */
export function answerPhotosApp(request: BenchRequest): BenchResponse | undefined {
  if (`${request.method} ${request.url.pathname}` !== 'GET /photos') return undefined;
  return { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: PAGE };
}
