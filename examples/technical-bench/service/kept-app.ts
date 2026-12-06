import type { BenchRequest, BenchResponse } from './routes.ts';

// What a front keeps in the browser beside a session: a draft in its tab, a cookie of its own, notes in a database
// it opens and migrates itself (156 · 2). It shows what it found when it loaded, and keeps more on a gesture.
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Kept bench</title></head><body>
<main>
  <p data-testid="draft"></p>
  <p data-testid="theme"></p>
  <ul data-testid="notes"></ul>
  <button id="keep" type="button">Keep my work</button>
</main>
<script>
  const opening = indexedDB.open('bench', 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore('notes', { keyPath: 'id' });
  opening.onsuccess = () => {
    const database = opening.result;
    const reading = database.transaction('notes').objectStore('notes').getAll();
    reading.onsuccess = () => {
      for (const note of reading.result) {
        const item = document.createElement('li');
        item.textContent = note.text;
        document.querySelector('[data-testid="notes"]').append(item);
      }
    };
    document.getElementById('keep').addEventListener('click', () => {
      sessionStorage.setItem('bench.draft', 'kept draft');
      document.cookie = 'bench.theme=dark; path=/';
      const writing = database.transaction('notes', 'readwrite');
      writing.objectStore('notes').put({ id: 'kept', text: 'kept note' });
    });
  };
  document.querySelector('[data-testid="draft"]').textContent = sessionStorage.getItem('bench.draft') ?? '';
  const theme = document.cookie.split('; ').find((cookie) => cookie.startsWith('bench.theme='));
  document.querySelector('[data-testid="theme"]').textContent = theme === undefined ? '' : theme.slice('bench.theme='.length);
</script>
</body></html>`;

/** The page, or undefined for a request that is not its. */
export function answerKeptApp(request: BenchRequest): BenchResponse | undefined {
  if (`${request.method} ${request.url.pathname}` !== 'GET /kept') return undefined;
  return { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: PAGE };
}
