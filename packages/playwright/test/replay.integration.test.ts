import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { PlaywrightBrowserClient } from '../src/playwright-browser-client';

// Served on one port, reached as `localhost` by the page and as `127.0.0.1` for the remote sheet:
// two host names, two origins — the cross-origin case the replay must still collect.
const FILES: Record<string, { contentType: string; body: string }> = {
  '/': {
    contentType: 'text/html',
    body: `<!doctype html><html><head>
      <link rel="stylesheet" href="http://127.0.0.1:PORT/remote.css">
      <link rel="stylesheet" href="/app.css">
      <style>.task { color: rgb(1, 2, 3) } .icon { mask: var(--icon-path) no-repeat center; mask-size: contain }</style>
      </head><body>
      <img src="/logo.svg" alt="">
      <label>Title <input id="title"></label>
      <button id="save">Save</button>
      <button id="sort">Sort<span style="display:none">By date</span></button>
      <ul><li class="task">Préparer</li><li class="task">Write tests</li><li class="task">Relire</li></ul>
      <label><input type="checkbox" id="done"> Done</label>
      <div id="card" draggable="true">Carte</div>
      <section id="column" data-testid="drop-done" style="min-height:80px">Done</section>
      <shadowed-field></shadowed-field>
      <script>
        customElements.define('shadowed-field', class extends HTMLElement {
          connectedCallback() { this.attachShadow({ mode: 'open' }).innerHTML = '<label>Shadowed <input></label>'; }
        });
      </script>
      </body></html>`,
  },
  '/account/orders': { contentType: 'text/html', body: '<!doctype html><html><body><h1>Orders</h1></body></html>' },
  '/help': { contentType: 'text/html', body: '<!doctype html><html><body><h1>Help</h1></body></html>' },
  '/logo.svg': { contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>' },
  '/remote.css': {
    contentType: 'text/css',
    body: "@font-face { font-family: Bold; src: url(bold.woff2) } body { font-family: Bold }",
  },
  // A rule no element uses: the browser never fetches its image, and never reaches the server that holds it.
  '/app.css': { contentType: 'text/css', body: '.badge { mask: var(--badge-path) no-repeat center; mask-size: contain } .unused { background: url(http://127.0.0.1:ELSEWHERE/tracker.png) }' },
  '/bold.woff2': { contentType: 'font/woff2', body: 'not-a-real-font' },
};

let server: http.Server;
let port: number;
let elsewhere: http.Server;
let elsewherePort: number;
const elsewhereHits: string[] = [];
let keyframes: Adapters.DomKeyframe[];
let outcome: Adapters.DomKeyframe | undefined;
let checked: Adapters.DomKeyframe | undefined;
let assets: Adapters.ReplayAssets;
let openedOn: Adapters.DomKeyframe | undefined;
let landedOn: string;
const asked: (string | undefined)[] = [];

beforeAll(async () => {
  server = http.createServer((request, response) => {
    const file = FILES[request.url ?? '/'];
    if (file === undefined) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'content-type': file.contentType }).end(file.body.replace('PORT', String(port)).replace('ELSEWHERE', String(elsewherePort)));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
  elsewhere = http.createServer((request, response) => {
    // `semantic-cucumber run`, played by a test beside this one, asks the ports after its own whether a report server stands there.
    if (request.url !== '/__semantic-cucumber') elsewhereHits.push(request.url ?? '');
    response.writeHead(200, { 'content-type': 'image/png' }).end();
  });
  await new Promise<void>((resolve) => elsewhere.listen(0, '127.0.0.1', resolve));
  elsewherePort = (elsewhere.address() as AddressInfo).port;

  const client = new PlaywrightBrowserClient({ baseUrl: `http://localhost:${port}`, replay: true });
  keyframes = [];
  client.replay!.onKeyframe((keyframe) => keyframes.push(keyframe));
  await client.open([], () => undefined);
  await client.fill({ kind: 'label', value: 'Title' }, 'Rédiger le rapport');
  await client.click({ kind: 'role', role: 'button', name: 'Save' });
  outcome = await client.replay!.captureOutcome();
  await client.check({ kind: 'label', value: 'Done' });
  await client.dragTo({ kind: 'text', value: 'Carte' }, { kind: 'testId', value: 'drop-done' });
  await client.focus({ kind: 'role', role: 'button', name: 'Save' });
  await client.press('Escape');
  await client.navigate('/');
  checked = await client.replay!.captureOutcome([
    {
      projection: { subject: 'tasks', select: '.task', selectKind: 'css', data: '(element) => ({ title: element.textContent.trim() })', mode: 'state', capture: false },
      items: [{ title: 'Write tests' }],
    },
  ]);
  assets = await client.replay!.assets();
  openedOn = client.replay!.startingPage();
  await client.close();

  const leaving = new PlaywrightBrowserClient({ baseUrl: `http://localhost:${port}`, replay: true });
  leaving.replay!.onKeyframe((keyframe) => asked.push(keyframe.gesture?.value));
  await leaving.open([], () => undefined);
  await leaving.navigate('/account/orders');
  await leaving.navigate('help');
  landedOn = await leaving.currentUrl();
  await leaving.close();
}, 60_000);

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await new Promise<void>((resolve) => elsewhere.close(() => resolve()));
});

/** The serialized node with this id, searched through the snapshot tree. */
function nodeById(node: unknown, id: number): Record<string, unknown> | undefined {
  const current = node as { id?: number; childNodes?: unknown[] };
  if (current.id === id) return current as Record<string, unknown>;
  for (const child of current.childNodes ?? []) {
    const found = nodeById(child, id);
    if (found !== undefined) return found;
  }
  return undefined;
}

describe('replay capture through the Playwright client', () => {
  it('takes a keyframe before each gesture, with its verb and value', () => {
    expect(keyframes.map((keyframe) => [keyframe.moment, keyframe.gesture?.verb, keyframe.gesture?.value])).toEqual([
      ['gesture', 'fill', 'Rédiger le rapport'],
      ['gesture', 'click', undefined],
      ['gesture', 'check', undefined],
      ['gesture', 'dragTo', undefined],
      ['gesture', 'focus', undefined],
      ['gesture', 'press', 'Escape'],
      ['gesture', 'navigate', `http://localhost:${port}/`],
    ]);
  });

  // The browser resolves an address without a leading slash against the base of the application, not the page shown.
  it('keeps of a navigation the address the browser opened, whatever the page it left', () => {
    expect(landedOn).toBe(`http://localhost:${port}/help`);
    expect(asked).toEqual([`http://localhost:${port}/account/orders`, `http://localhost:${port}/help`]);
  });

  it('keeps the stylesheets’ text in the store and leaves only a reference in each keyframe', () => {
    for (const keyframe of [...keyframes, outcome!]) {
      expect(JSON.stringify(keyframe.snapshot)).not.toContain('rgb(1, 2, 3)');
      expect(JSON.stringify(keyframe.snapshot)).toMatch(/replay-css:[0-9a-f]{64}/);
    }
    const sheets = Object.values(assets.contents).map((content) => Buffer.from(content.base64, 'base64').toString());
    expect(sheets.filter((text) => text.includes('rgb(1, 2, 3)'))).toHaveLength(1);
  });

  it('keeps a style tag as written, where the CSSOM would lose a shorthand holding a var()', () => {
    const sheets = Object.values(assets.contents).map((content) => Buffer.from(content.base64, 'base64').toString());
    expect(sheets.find((text) => text.includes('rgb(1, 2, 3)'))).toContain('mask: var(--icon-path) no-repeat center');
  });

  it('points a linked stylesheet to the file received, without inlining a CSSOM reading of it', () => {
    for (const keyframe of keyframes) {
      expect(JSON.stringify(keyframe.snapshot)).toContain(`"href":"http://localhost:${port}/app.css"`);
      expect(JSON.stringify(keyframe.snapshot).match(/replay-css:/g)).toHaveLength(1);
    }
    const served = assets.contents[assets.byUrl[`http://localhost:${port}/app.css`]!]!;
    expect(Buffer.from(served.base64, 'base64').toString()).toContain('mask: var(--badge-path) no-repeat center');
  });

  it('keeps the page the browser opened on, before any gesture', () => {
    expect(openedOn?.url).toBe(`http://localhost:${port}/`);
    expect(JSON.stringify(openedOn?.snapshot)).toContain('Save');
  });

  it('finds the checked box, the dragged card, the zone it is dropped on and the button given the focus', () => {
    const [, , check, drag, focus, press] = keyframes;
    expect(nodeById(focus!.snapshot, focus!.gesture!.target.nodeId!)).toMatchObject({ tagName: 'button', attributes: { id: 'save' } });
    expect(nodeById(check!.snapshot, check!.gesture!.target.nodeId!)).toMatchObject({ tagName: 'input', attributes: { type: 'checkbox' } });
    expect(nodeById(drag!.snapshot, drag!.gesture!.target.nodeId!)).toMatchObject({ attributes: { id: 'card' } });
    expect(nodeById(drag!.snapshot, drag!.gesture!.destination!.nodeId!)).toMatchObject({ attributes: { id: 'column' } });
    expect(JSON.stringify(drag!.snapshot)).not.toContain('data-semantic-replay-destination');
    expect(press!.gesture!.target).toEqual({});
  });

  it('marks, in the keyframe of a key press, the element given the focus as the one the key acts on', () => {
    const press = keyframes[5]!;
    expect(press.gesture!.verb).toBe('press');
    expect(press.interactives!.filter((element) => element.acted === true).map((element) => element.name)).toEqual(['Save']);
  });

  it('finds the gesture’s target in the keyframe taken just before', () => {
    const [fill, click] = keyframes;
    expect(nodeById(fill!.snapshot, fill!.gesture!.target.nodeId!)).toMatchObject({ tagName: 'input' });
    expect(nodeById(click!.snapshot, click!.gesture!.target.nodeId!)).toMatchObject({ tagName: 'button' });
    expect(click!.gesture!.target.box!.width).toBeGreaterThan(0);
  });

  it('lists in each keyframe the visible interactive elements by their rendered name, and the one the gesture acts on', () => {
    const [fill, click] = keyframes;
    expect(click!.interactives!.map(({ role, name }) => ({ role, name }))).toEqual([
      { role: 'textbox', name: 'Title' },
      { role: 'button', name: 'Save' },
      { role: 'button', name: 'Sort' },
      { role: 'checkbox', name: 'Done' },
    ]);
    expect(fill!.interactives!.find((element) => element.acted)).toMatchObject({ role: 'textbox', nodeId: fill!.gesture!.target.nodeId });
    expect(click!.interactives!.find((element) => element.acted)).toMatchObject({ role: 'button', name: 'Save' });
    expect(openedOn!.interactives!.length).toBe(4);
  });

  it('captures the typed value, absent from the HTML, in the keyframe after', () => {
    const [fill] = keyframes;
    const input = nodeById(outcome!.snapshot, fill!.gesture!.target.nodeId!) as { attributes: Record<string, unknown> };
    expect(input.attributes.value).toBe('Rédiger le rapport');
  });

  it('collects the logo, the cross-origin stylesheet and the font it declares', () => {
    expect(Object.keys(assets.byUrl).sort()).toEqual([
      `http://127.0.0.1:${port}/bold.woff2`,
      `http://127.0.0.1:${port}/remote.css`,
      `http://localhost:${port}/app.css`,
      `http://localhost:${port}/logo.svg`,
    ]);
  });

  // From the machine that runs the tests, Node reaches what the page only names: a cloud's metadata, an internal service.
  it('downloads nothing from a server the browser never reached, and reports what it names missing', () => {
    expect([elsewhereHits, assets.missing]).toEqual([[], [`http://127.0.0.1:${elsewherePort}/tracker.png`]]);
  });

  it('highlights the one element the assertion matched, leaving no mark in the page', () => {
    expect(checked!.highlights).toHaveLength(1);
    expect(checked!.highlights![0]!.matched).toBe(true);
    const node = nodeById(checked!.snapshot, checked!.highlights![0]!.nodeId!) as { childNodes: { textContent?: string }[]; attributes: Record<string, unknown> };
    expect(node.childNodes[0]!.textContent).toBe('Write tests');
    expect(JSON.stringify(checked!.snapshot)).not.toContain('data-semantic-replay-highlight');
  });
});

describe('the focus given through the Playwright client', () => {
  // A focus that silently lands nowhere sends the next key press elsewhere, far from the step that erred.
  it('refuses an element that cannot receive focus', async () => {
    const client = new PlaywrightBrowserClient({ baseUrl: `http://localhost:${port}` });
    await client.open([], () => undefined);
    try {
      await expect(client.focus({ kind: 'text', value: 'Carte' })).rejects.toThrow(/cannot receive focus/);
    } finally {
      await client.close();
    }
  }, 30_000);

  it('gives focus to a field inside a web component, whose host the document holds as active', async () => {
    const client = new PlaywrightBrowserClient({ baseUrl: `http://localhost:${port}` });
    await client.open([], () => undefined);
    try {
      await expect(client.focus({ kind: 'label', value: 'Shadowed' })).resolves.toBeUndefined();
    } finally {
      await client.close();
    }
  }, 30_000);
});
