import type { BenchRequest, BenchResponse } from './routes.ts';

// What the capture must tell of a screen beside its actions. A page shown in an element its declaration misnames. A
// notice clicked beside its only button, a frame the size of its button, a label around its box, and a row whose label
// stands beside its box. A list longer
// than the inventory keeps. A web component whose buttons stand in a shadow root, beside a plain one.
const page = (title: string, main: string) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head><body>
${main}
</body></html>`;

const MISPLACED = page('Notes', `<main class="notes-board"><h2 data-testid="notes">Notes</h2><button type="button">Pin a note</button></main>`);

const DRAFTS = page(
  'Drafts',
  `<main class="drafts"><h2 data-testid="drafts">Drafts</h2>
  <div class="notice" style="position:relative;width:600px;padding:8px 120px 8px 8px">Drafts are kept for thirty days, then removed <button type="button" style="position:absolute;right:4px;top:4px">Dismiss the notice</button></div>
  <div class="save-frame" style="display:inline-block"><button type="button">Save the draft</button></div>
  <label class="keep" style="display:block;width:600px"><input type="checkbox"> Keep the draft for later use, as long as the account stays open</label>
  <div class="remember" style="width:600px"><input type="checkbox" id="remember"><label for="remember">Remember this choice for every visit to the account</label></div>
</main>`,
);

const CROWD = page('Crowd', `<main class="crowd"><h2 data-testid="crowd">Crowd</h2>${Array.from({ length: 450 }, (_, index) => `<button type="button">Seat ${index + 1}</button>`).join('')}</main>`);

const WIDGETS = page(
  'Widgets',
  `<main class="widgets"><h2 data-testid="widgets">Widgets</h2><shop-rating></shop-rating><button type="button">Skip the rating</button></main>
<script>customElements.define('shop-rating', class extends HTMLElement {
  connectedCallback() {
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = '<button type="button">Rate five</button><button type="button">Rate one</button><button type="button" hidden>Rate zero</button><p data-testid="rated"></p>';
    root.querySelector('button').addEventListener('click', () => { root.querySelector('p').textContent = 'Rated five'; });
  }
});</script>`,
);

const SCREENS: Readonly<Record<string, string>> = { '/misplaced': MISPLACED, '/drafts': DRAFTS, '/crowd': CROWD, '/widgets': WIDGETS };

/** The screen, or undefined for a request that is not one of them. */
export function answerCaptureApp(request: BenchRequest): BenchResponse | undefined {
  const screen = request.method === 'GET' ? SCREENS[request.url.pathname] : undefined;
  return screen === undefined ? undefined : { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: screen };
}
