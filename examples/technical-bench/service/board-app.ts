import type { BenchRequest, BenchResponse } from './routes.ts';

// Buttons that show an icon and no name. A closing cross alone in the head of the board, its own: the frame of the
// shop is shown in `header`. A bar of formatting icons, each wrapped
// alone in its tooltip, the last one always disabled. Two arrows side by side, the first always disabled. A gallery
// whose photos each hold a removing cross. Nothing names any of them for a screen reader.
const ICON = `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2h12v12H2z"/></svg>`;

const icon = (classes: string, disabled = false) => `<button type="button" class="${classes}"${disabled ? ' disabled' : ''}>${ICON}</button>`;

const photo = (color: string) =>
  `<li><img alt="" width="48" height="48" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='48' height='48'%3E%3Crect width='48' height='48' fill='%23${color}'/%3E%3C/svg%3E">${icon('remove')}</li>`;

const BOARD = `<!doctype html><html><head><meta charset="utf-8"><title>Board</title></head><body>
<div class="board-head"><h1 data-testid="board-title">Board</h1>${icon('close')}</div>
<main>
  <div class="toolbar"><span class="tip">${icon('icon icon-bold')}</span><span class="tip">${icon('icon icon-italic')}</span><span class="tip">${icon('icon icon-copy', true)}</span></div>
  <div class="arrows">${icon('arrow previous', true)}${icon('arrow next')}</div>
  <ul class="gallery">${photo('d33')}${photo('3d3')}${photo('33d')}</ul>
</main>
</body></html>`;

/** The board, or undefined for a request that is not it. */
export function answerBoardApp(request: BenchRequest): BenchResponse | undefined {
  return request.method === 'GET' && request.url.pathname === '/board' ? { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: BOARD } : undefined;
}
