import type { BenchRequest, BenchResponse } from './routes.ts';

// Reserved in the suite but served to anyone on purpose, as an application whose test environment signs everyone in.
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Archive bench</title></head><body>
<main>
  <h1>Archived notes</h1>
  <ul class="archived"><li>First note</li><li>Second note</li></ul>
</main>
</body></html>`;

/** The page, or undefined for a request that is not its. */
export function answerArchiveApp(request: BenchRequest): BenchResponse | undefined {
  if (`${request.method} ${request.url.pathname}` !== 'GET /archive') return undefined;
  return { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: PAGE };
}
