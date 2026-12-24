import { Window } from '../../../page-window';
import { afterEach, describe, expect, it } from 'vitest';
import type { ProjectChoice } from '../../../../../src/workspace/registry/applications/project-choices';
import type { ApplicationExchanges } from '../../../../../src/model/judgements/application/application-exchanges';
import type { ApplicationMapView, ArrowPayload, MapService } from '../../../../../src/report/pages/application/map/application-map';
import { mapPageOf } from '../home/map-page';
import type { ArrowProof } from '../../../../../src/model/judgements/application/arrow-proof';
import type { CallSample } from '../../../../../src/model/facts/run/call-samples';
import type { CrossingChain } from '../../../../../src/model/judgements/application/crossing-scenarios';

let window: Window;
let scrolledTo: string[];

afterEach(async () => {
  await window.happyDOM.close();
});

const project = (name: string): ProjectChoice => ({ id: name, name, path: `/work/${name}`, live: true, current: false, application: 'Marketplace' });
const services: MapService[] = [
  { project: project('catalog'), index: 0 },
  { project: project('api'), index: 1 },
  { project: project('front'), index: 2 },
];
const chains: CrossingChain[] = [
  {
    eventId: 'ProductWithdrawn',
    route: ['catalog', 'api', 'front'],
    events: ['ProductWithdrawn', 'withdrawalsPushed'],
    hops: [
      { fromService: 'catalog', toService: 'api', eventId: 'ProductWithdrawn' },
      { fromService: 'api', toService: 'front', eventId: 'withdrawalsPushed' },
    ],
    tree: [{ hop: 0, onward: [{ hop: 1, onward: [] }] }],
    shape: { service: 'catalog', onward: [{ service: 'api', onward: [{ service: 'front', onward: [] }] }] },
    loose: false,
    scenarios: [
      { service: 'catalog', address: 'features/publish.feature:3', title: 'Withdrawals are published', status: 'passed', actor: { name: 'warehouse', kind: 'webhook' } },
      { service: 'catalog', address: 'features/added.feature:12', title: 'An added product is published', status: 'failed', received: { event: 'ProductAdded', outside: true } },
    ],
  },
  {
    eventId: 'OrderDeleted',
    route: ['api'],
    events: ['OrderDeleted'],
    hops: [],
    tree: [],
    shape: { service: 'api', onward: [] },
    loose: true,
    scenarios: [{ service: 'api', address: 'features/delete.feature:18', title: 'Deleting an order says so', status: 'passed' }],
  },
];

const exchanges: ApplicationExchanges = {
  services: ['catalog', 'api', 'front'].map((name) => ({ name, measured: true, emits: 1, receives: 1 })),
  edges: [
    { eventId: 'ProductWithdrawn', fromService: 'catalog', toService: 'api', toScenarios: 2 },
    { eventId: 'withdrawalsPushed', fromService: 'api', toService: 'front', toScenarios: 1 },
  ],
  loose: [{ eventId: 'OrderDeleted', fromService: 'api' }],
};

const arrows: ArrowPayload[] = [
  { fromService: 'catalog', toService: 'api', eventId: 'ProductWithdrawn', published: '{"type":"ProductWithdrawn","id":"io://9"}', received: '{"type":"ProductWithdrawn","id":"io://1"}', receivers: 2 },
  { fromService: 'api', toService: 'front', eventId: 'withdrawalsPushed', published: '{"status":"down"}', receivers: 1 },
  { fromService: 'api', eventId: 'OrderDeleted', receivers: 0 },
];

async function render(view: ApplicationMapView, hash = ''): Promise<Document> {
  window = new Window({ url: `http://localhost/applications/Marketplace/${hash}` });
  Object.assign(window, { fetch: () => new Promise(() => undefined) });
  scrolledTo = [];
  window.HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
    scrolledTo.push(this.id);
  };
  window.document.write(mapPageOf(view));
  await window.happyDOM.waitUntilComplete();
  return window.document as unknown as Document;
}

function page(hash = '', shown: CrossingChain[] = chains): Promise<Document> {
  return render({ services, chains: shown, exchanges, arrows }, hash);
}

const listed = (document: Document): string[] => Array.from(document.querySelectorAll('#amapArrow .amap-others .amap-group code, #amapArrow .amap-others .amap-sc-t')).map((element) => element.textContent ?? '');
const shown = (document: Document) => document.querySelector('#amapArrow .amap-shown-title')?.textContent;
const clickEdge = (document: Document, eventId: string) => (document.querySelector(`.amap-map .edge[data-event="${eventId}"]`) as HTMLElement).dispatchEvent(new window.Event('click') as unknown as Event);
const openBox = (document: Document) => (document.querySelector('#amapArrow .amap-open') as HTMLElement).click();
const boxOpen = (document: Document) => document.getElementById('amapStage')?.classList.contains('open');

// happy-dom keeps an element's computed style until the element itself changes, whatever its ancestors do: the desk,
// now deeper than the body's own child, is touched before each reading so that its style is computed again.
function deskTransitionName(): string {
  const desk = window.document.querySelector('.desk')!;
  desk.setAttribute('data-read', '');
  desk.removeAttribute('data-read');
  return window.getComputedStyle(desk).getPropertyValue('view-transition-name');
}

async function deskPage(): Promise<Document> {
  window = new Window({ url: 'http://localhost/applications/Marketplace/' });
  Object.assign(window, { fetch: () => new Promise(() => undefined) });
  window.document.write(mapPageOf({ services, chains, exchanges, arrows }, { style: '.desk { view-transition-name: desk; }' }));
  await window.happyDOM.waitUntilComplete();
  return window.document as unknown as Document;
}

describe("the map of an application, the scenarios behind its arrows and their Boxes", () => {
  it('shows the map alone at first, said under its title once, with what a click on a service or an arrow gives', async () => {
    const document = await page();

    expect(document.querySelector('.amap-map .map')).not.toBeNull();
    expect(document.getElementById('amapArrow')?.hidden).toBe(true);
    expect(document.querySelector('#exchanges .app-section-head span')).toBeNull();
    expect(document.querySelector('#exchanges .amap-intro')?.innerHTML).toBe(
      "Ce que les tests de chaque service montrent de leurs échanges, d'après leurs derniers runs.<br>Cliquez un service pour voir ses liens, une flèche pour voir ce qu'elle porte, sa fiabilité et les scénarios qui la font passer.",
    );
    expect(boxOpen(document)).toBe(false);
    expect(document.querySelector('#amapFrame')?.getAttribute('src')).toBeNull();
  });

  it('shows under a clicked arrow the first scenario of the chain it starts, and lists the others that take it, each chain with its whole route', async () => {
    const document = await page();

    clickEdge(document, 'ProductWithdrawn');
    expect(document.querySelector('#amapArrow h3 + .amap-scenario')).not.toBeNull();
    expect(document.querySelector('#amapArrow .amap-shown-label')?.textContent).toBe('Scénario :');
    expect(shown(document)).toBe('Withdrawals are published');
    expect(document.querySelector('#amapArrow .amap-open')?.textContent).toBe('→ Voir la vue Box');
    expect(document.querySelector('#amapArrow .amap-others summary')?.textContent).toBe('1 autre scénario');
    expect(listed(document)).toEqual(['ProductWithdrawn', 'Withdrawals are published', 'An added product is published']);
    expect(document.querySelector('#amapArrow .amap-route')?.querySelectorAll('.mark')).toHaveLength(3);
    expect(document.querySelectorAll('#amapArrow .amap-dot')[1]?.classList.contains('fail')).toBe(true);
  });

  it('opens an arrow reached at the keyboard on Enter, as on a click, and keeps the key from scrolling the page', async () => {
    const document = await page();
    const arrow = document.querySelector('.amap-map .edge[data-event="ProductWithdrawn"]') as HTMLElement;
    const key = new window.KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true }) as unknown as KeyboardEvent;

    arrow.dispatchEvent(key);

    expect([shown(document), key.defaultPrevented]).toEqual(['Withdrawals are published', true]);
  });

  it('says of an event no service is tested receiving that no receiver is tested', async () => {
    const document = await page('', [chains[1]!, { ...chains[1]!, scenarios: [{ ...chains[1]!.scenarios[0]!, address: 'features/delete.feature:30', title: 'Deleting twice says so' }] }]);

    clickEdge(document, 'OrderDeleted');
    expect(document.querySelector('#amapArrow .amap-route')?.textContent).toContain('aucun récepteur testé');
  });

  it('shows the first scenario of the first chain an arrow is on, even past its first hop', async () => {
    const document = await page();

    clickEdge(document, 'withdrawalsPushed');
    expect(shown(document)).toBe('Withdrawals are published');
    clickEdge(document, 'OrderDeleted');
    expect(shown(document)).toBe('Deleting an order says so');
    expect(document.querySelector('#amapArrow .amap-others')).toBeNull();
  });

  it('opens on the first chain an arrow of the map is on, from its address, without opening the Box', async () => {
    const document = await page('#event=withdrawalsPushed');

    expect(shown(document)).toBe('Withdrawals are published');
    expect(boxOpen(document)).toBe(false);
  });

  it('brings the map into view for a reader arriving on an arrow, rather than leaving them at the top of the page', async () => {
    await page('#event=withdrawalsPushed');

    expect(scrolledTo).toEqual(['exchanges']);
  });

  it('leaves a reader arriving with no arrow at the top of the page', async () => {
    await page();

    expect(scrolledTo).toEqual([]);
  });

  it('shows another scenario of the arrow once it is picked in the list, the Box still closed', async () => {
    const document = await page();

    clickEdge(document, 'ProductWithdrawn');
    (document.querySelectorAll('#amapArrow .amap-sc')[1] as HTMLElement).click();
    expect(shown(document)).toBe('An added product is published');
    expect(document.querySelector('#amapArrow .amap-shown-where .amap-failed')?.textContent).toBe('en échec au dernier run');
    expect(document.querySelector('#amapArrow .amap-sc.on .amap-sc-t')?.textContent).toBe('An added product is published');
    expect(boxOpen(document)).toBe(false);
  });

  it("opens the shown scenario's Box over the whole page, from its service's report, embedded with the application's links", async () => {
    const document = await page();

    clickEdge(document, 'ProductWithdrawn');
    openBox(document);
    expect(boxOpen(document)).toBe(true);
    expect(document.getElementById('amapStage')?.getAttribute('aria-hidden')).toBe('false');
    expect(document.querySelector('#amapFrame')?.getAttribute('src')).toBe('service/0?embed=box&scenario=features%2Fpublish.feature%3A3');
    expect(document.querySelector('#amapTitle h2')?.textContent).toBe('Withdrawals are published');
    expect(document.querySelector('#amapWhere a')?.getAttribute('href')).toBe('../../projects/catalog/#explore=scenario&view=box&scenario=features%2Fpublish.feature%3A3');
    expect(window.location.hash).toBe('#scenario=catalog%7Cfeatures%2Fpublish.feature%3A3%7CProductWithdrawn');
  });

  it('closes the Box by its cross or by Escape, back on the map', async () => {
    const document = await page();

    clickEdge(document, 'ProductWithdrawn');
    openBox(document);
    (document.getElementById('amapClose') as HTMLElement).click();
    expect(boxOpen(document)).toBe(false);
    expect(window.location.hash).toBe('');

    openBox(document);
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }) as unknown as Event);
    expect(boxOpen(document)).toBe(false);
    expect(document.getElementById('amapClose')?.getAttribute('aria-label')).toBe('Fermer');
  });

  it('recalls over the Box the arrow it was reached from, and goes through the scenarios of that arrow without closing', async () => {
    const document = await page();

    clickEdge(document, 'ProductWithdrawn');
    openBox(document);
    expect(document.getElementById('amapFrom')?.textContent).toBe('catalog → api · ProductWithdrawn');
    expect(document.getElementById('amapPlace')?.textContent).toBe('1 / 2');
    expect((document.getElementById('amapPrevious') as HTMLButtonElement).disabled).toBe(true);

    (document.getElementById('amapNext') as HTMLElement).click();
    expect(document.querySelector('#amapTitle h2')?.textContent).toBe('An added product is published');
    expect(document.getElementById('amapPlace')?.textContent).toBe('2 / 2');
    expect((document.getElementById('amapNext') as HTMLButtonElement).disabled).toBe(true);
    expect(shown(document)).toBe('An added product is published');

    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowLeft' }) as unknown as Event);
    expect(document.querySelector('#amapTitle h2')?.textContent).toBe('Withdrawals are published');
    expect(boxOpen(document)).toBe(true);
  });

  it('leaves the arrow keys alone while the Box is closed', async () => {
    const document = await page();

    clickEdge(document, 'ProductWithdrawn');
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight' }) as unknown as Event);
    expect(shown(document)).toBe('Withdrawals are published');
    expect(boxOpen(document)).toBe(false);
  });

  it("opens straight on a scenario's Box from its address, its arrow told under the map", async () => {
    const document = await page('#scenario=api%7Cfeatures%2Fdelete.feature%3A18%7COrderDeleted');

    expect(boxOpen(document)).toBe(true);
    expect(document.querySelector('#amapFrame')?.getAttribute('src')).toBe('service/1?embed=box&scenario=features%2Fdelete.feature%3A18');
    expect(document.querySelector('#amapArrow h3')?.textContent).toBe('OrderDeleted');
  });

  it('fades the Box in and out, unless the reader asks for less motion', async () => {
    const document = await page();
    const style = Array.from(document.querySelectorAll('style')).map((element) => element.textContent).join('');

    expect(style).toMatch(/\.amap-stage \{[^}]*opacity: 0;[^}]*transition: opacity/);
    expect(style).toMatch(/prefers-reduced-motion: reduce\) \{ \.amap-stage, \.amap-stage\.open \{ transition: none; \} \}/);
  });

  it('never scrolls the page when an arrow is clicked', async () => {
    const document = await page();
    let scrolled = 0;
    Object.assign(window.HTMLElement.prototype, { scrollIntoView: () => (scrolled += 1) });

    clickEdge(document, 'withdrawalsPushed');
    (document.querySelector('.amap-map .call') as HTMLElement | null)?.dispatchEvent(new window.Event('click') as unknown as Event);
    expect(scrolled).toBe(0);
  });

  it('zooms the map in and out by its buttons, and fits it back to its frame', async () => {
    const document = await page();
    const zoom = (which: string) => (document.querySelector(`.amap-zoom [data-zoom="${which}"]`) as HTMLElement).click();
    const scale = () => /scale\(([\d.]+)\)/.exec((document.getElementById('amapCanvas') as HTMLElement).style.transform)?.[1];

    expect(scale()).toBe('1');
    zoom('in');
    expect(scale()).toBe('1.25');
    zoom('out');
    zoom('out');
    expect(scale()).toBe('0.8');
    zoom('fit');
    expect(scale()).toBe('1');
    expect(document.querySelector('.amap-zoom [data-zoom="fit"]')?.textContent).toBe('Ajuster');
  });

  it('puts the map and its side panel over the whole window, what they show kept, and gives them back their place', async () => {
    const document = await page();
    const full = () => document.querySelector('.amap-zoom [data-zoom="full"]') as HTMLElement;
    const covers = () => document.getElementById('amapBoard')?.classList.contains('amap-full');

    clickEdge(document, 'ProductWithdrawn');
    expect(full().textContent).toBe('⤢ Plein écran');
    full().click();
    expect(covers()).toBe(true);
    expect(full().getAttribute('aria-pressed')).toBe('true');
    expect(full().textContent).toBe('✕ Quitter');
    expect(document.body.classList.contains('amap-full-page')).toBe(true);
    expect(shown(document)).toBe('Withdrawals are published');
    expect(window.location.hash).toBe('');

    full().click();
    expect(covers()).toBe(false);
    expect(document.body.classList.contains('amap-full-page')).toBe(false);
    expect(shown(document)).toBe('Withdrawals are published');
  });

  it('lifts the desk out of its view transition while the map covers the window, or the frame bar would stay over it', async () => {
    const document = await deskPage();

    expect(deskTransitionName()).toBe('desk');
    (document.querySelector('.amap-zoom [data-zoom="full"]') as HTMLElement).click();
    expect(deskTransitionName()).toBe('none');
  });

  it('lifts the desk out of its view transition while a Box covers the window, and gives it back once the Box is closed', async () => {
    const document = await deskPage();

    clickEdge(document, 'ProductWithdrawn');
    openBox(document);
    expect(deskTransitionName()).toBe('none');
    (document.getElementById('amapClose') as HTMLElement).click();
    expect(deskTransitionName()).toBe('desk');
  });

  it('closes the Box first, then the side panel, then the full screen, on Escape', async () => {
    const document = await page();
    const covers = () => document.getElementById('amapBoard')?.classList.contains('amap-full');
    const escape = () => document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }) as unknown as Event);

    clickEdge(document, 'ProductWithdrawn');
    (document.querySelector('.amap-zoom [data-zoom="full"]') as HTMLElement).click();
    openBox(document);
    escape();
    expect(boxOpen(document)).toBe(false);
    expect(covers()).toBe(true);
    escape();
    expect((document.getElementById('amapArrow') as HTMLElement).hidden).toBe(true);
    expect(covers()).toBe(true);
    escape();
    expect(covers()).toBe(false);
  });

  it('draws the full screen under the Box, so that the Box opens over it', async () => {
    const document = await page();
    const style = Array.from(document.querySelectorAll('style')).map((element) => element.textContent).join('');
    const layer = (selector: string) => Number(new RegExp(`${selector.replace(/\./g, '\\.')} \\{[^}]*z-index: (\\d+)`).exec(style)?.[1]);

    expect(layer('.amap.amap-full')).toBeLessThan(layer('.amap-stage'));
  });

  it('drags the map about, and a drag that ends on an arrow does not click it', async () => {
    const document = await page();
    const viewport = document.querySelector('.amap-map') as HTMLElement;
    const pointer = (type: string, x: number, y: number) => new window.PointerEvent(type, { clientX: x, clientY: y, bubbles: true });

    viewport.dispatchEvent(pointer('pointerdown', 10, 10) as unknown as Event);
    window.dispatchEvent(pointer('pointermove', 40, 30));
    window.dispatchEvent(pointer('pointerup', 40, 30));
    clickEdge(document, 'ProductWithdrawn');
    expect((document.getElementById('amapCanvas') as HTMLElement).style.transform).toBe('translate(30px,20px) scale(1)');
    expect(document.getElementById('amapArrow')?.hidden).toBe(true);

    clickEdge(document, 'ProductWithdrawn');
    expect(document.getElementById('amapArrow')?.hidden).toBe(false);
  });

  it('draws the chain of the shown scenario on the map', async () => {
    const document = await page();
    const onPath = (selector: string, attribute: string) => Array.from(document.querySelectorAll(`.amap-map ${selector}`)).map((element) => element.getAttribute(attribute));

    clickEdge(document, 'ProductWithdrawn');
    expect(onPath('.edge.path', 'data-event')).toEqual(['ProductWithdrawn', 'withdrawalsPushed']);
    expect(onPath('.node.origin', 'data-service')).toEqual(['catalog']);
    expect(onPath('.node.path', 'data-service')).toEqual(['catalog', 'api', 'front']);

    clickEdge(document, 'OrderDeleted');
    expect(onPath('.edge.path', 'data-event')).toEqual(['OrderDeleted']);
    expect(onPath('.node.origin', 'data-service')).toEqual(['api']);
  });

  it('draws what starts the shown scenario on its service: its actor with the icon of its kind, or the event it receives', async () => {
    const document = await page();

    clickEdge(document, 'ProductWithdrawn');
    expect(document.querySelector('.amap-map .origin-actor')?.getAttribute('data-kind')).toBe('webhook');
    expect(document.querySelector('.amap-map .origin-actor .origin-name')?.textContent).toBe('warehouse');
    expect(document.querySelector('.amap-map .origin-actor .origin-kind')?.textContent).toBe('Webhook');
    expect(document.querySelector('.amap-map .origin-actor svg.globe, .amap-map .origin-actor g.globe')).not.toBeNull();

    (document.querySelectorAll('#amapArrow .amap-sc')[1] as HTMLElement).click();
    expect(document.querySelector('.amap-map .origin-actor')?.getAttribute('data-kind')).toBe('event');
    expect(document.querySelector('.amap-map .origin-actor .origin-name')?.textContent).toBe('reçoit ProductAdded');
    expect(document.querySelector('.amap-map .origin-actor .origin-kind')?.textContent).toBe('sans émetteur testé');
    expect(document.querySelector('.amap-map .origin-actor svg.event')).not.toBeNull();
  });

  it('tells under the map what a clicked arrow carried, as published and as received, and how many scenarios receive it', async () => {
    const document = await page();
    const text = (selector: string) => document.querySelector(`#amapArrow ${selector}`)?.textContent;

    clickEdge(document, 'ProductWithdrawn');
    expect(document.getElementById('amapArrow')?.hidden).toBe(false);
    expect(text('h3')).toBe('ProductWithdrawn');
    expect(text('.amap-received-count')).toBe('catalog → api : reçu dans 2 scénarios de api.');
    expect(text('.amap-published pre')).toBe('{\n  "type": "ProductWithdrawn",\n  "id": "io://9"\n}');
    expect(text('.amap-received pre')).toBe('{\n  "type": "ProductWithdrawn",\n  "id": "io://1"\n}');

    clickEdge(document, 'withdrawalsPushed');
    expect(text('.amap-received pre')).toBeUndefined();
    expect(text('.amap-received .amap-none-payload')).toBe("aucun payload reçu observé");
  });

  it('says in the Box that each service is tested on its own, before one reads the chain', async () => {
    const document = await page();
    const key = document.querySelector('#amapStage .amap-key');

    expect(key?.textContent).toContain('Réactions couvertes par les tests de chaque service — exécutions indépendantes.');
    expect(key?.compareDocumentPosition(document.getElementById('amapFrame')!)).toBe(4);
  });

  it('offers a filter only past ten scenarios, and keeps those it names', async () => {
    const many = { ...chains[0]!, scenarios: Array.from({ length: 11 }, (_, at) => ({ service: 'catalog', address: `features/many.feature:${at + 1}`, title: at === 7 ? 'A rare product is published' : `Product ${at + 1} is published`, status: 'passed' })) };
    const document = await page('', [many]);

    clickEdge(document, 'ProductWithdrawn');
    const filter = document.querySelector('#amapArrow .amap-filter') as HTMLInputElement;
    filter.value = 'rare';
    filter.dispatchEvent(new window.Event('input', { bubbles: true }) as unknown as Event);
    expect(listed(document)).toEqual(['ProductWithdrawn', 'A rare product is published']);

    const few = await page();
    clickEdge(few, 'ProductWithdrawn');
    expect(few.querySelector('#amapArrow .amap-filter')).toBeNull();
  });

  describe('what an event arrow proves', () => {
    const proof = (level: ArrowProof['level'], receivers: ArrowProof['receivers']): ArrowProof => ({ fromService: 'catalog', toService: 'api', eventId: 'ProductWithdrawn', level, deciding: [], receivers });
    const message = (payload: object) => JSON.stringify({ type: 'ProductWithdrawn', payload });
    const proven = proof('content', [
      { title: 'Withdrawals are read', useCases: ['Read withdrawals'], status: 'credible', mismatches: [], received: message({ at: 'today', count: 3 }), nearest: message({ at: 'now', count: 1 }) },
      {
        title: 'Withdrawals without a date',
        useCases: ['Read withdrawals'],
        status: 'hypothetical',
        mismatches: [{ kind: 'missing', path: 'at' }, { kind: 'type', path: 'count', expected: 'number', received: 'string' }],
        received: message({ count: '3' }),
        nearest: message({ at: 'now', count: 1 }),
      },
      { title: 'Withdrawals refused', useCases: ['Refuse withdrawals'], status: 'hypothetical', mismatches: [{ kind: 'value', path: 'status', expected: '"ok"', received: '"down"' }, { kind: 'extra', path: 'reason' }] },
      { title: 'Withdrawals from an old run', useCases: ['Refuse withdrawals'], status: 'unjudged', mismatches: [] },
    ]);
    const proofPage = (proofs: readonly ArrowProof[]) => render({ services, chains, exchanges, arrows, proofs });
    const said = (document: Document) => document.querySelector('#amapArrow .amap-proof-said')?.textContent;
    const rated = (document: Document) => Array.from(document.querySelectorAll('#amapArrow .amap-proof-level, #amapArrow .amap-proof-method')).map((line) => line.textContent);

    it('says an arrow joined by content, with how many scenarios of its receiver are fed what its emitter publishes', async () => {
      const document = await proofPage([proven]);

      clickEdge(document, 'ProductWithdrawn');
      expect(rated(document)).toEqual(['Fiabilité du lien : bonne', "Méthode : nom de l'événement et contenu des messages"]);
      expect(document.querySelector('#amapArrow .amap-proof-level b')?.className).toBe('content');
      expect(said(document)).toBe(
        "1 scénario de api sur 4 reçoit un message de même forme que ce que catalog publie dans ses tests (mêmes champs, mêmes types) : l'événement a de bonnes chances d'être traité par les use cases de api qui le reçoivent. Les deux suites restent jouées séparément.",
      );
      expect(document.querySelector('.amap-map .edge[data-event="ProductWithdrawn"]')?.classList.contains('unproven')).toBe(false);
    });

    const panels = (document: Document) => Array.from(document.querySelectorAll<HTMLDetailsElement>('#amapArrow .amap-receiver'));
    const panelOf = (document: Document, title: string) => panels(document).find((panel) => panel.querySelector('summary')?.textContent?.startsWith(title))!;
    const differencesOf = (panel: Element) => Array.from(panel.querySelectorAll('.amap-differences li')).map((line) => line.textContent);
    const noteOf = (panel: Element) => panel.querySelector('.amap-receiver-note')?.textContent;

    it('lists the scenarios of the receiver by use case, each folded under its title and how many differences it has', async () => {
      const document = await proofPage([proven]);

      clickEdge(document, 'ProductWithdrawn');
      expect(Array.from(document.querySelectorAll('#amapArrow .amap-receivers > li')).map((group) => group.querySelector('.amap-use-case')?.textContent)).toEqual([
        'Read withdrawals',
        'Refuse withdrawals · aucun scénario crédible pour ce use case',
      ]);
      expect(panels(document).map((panel) => `${panel.className.split(' ')[1]}|${panel.querySelector('summary')?.textContent}`)).toEqual([
        'credible|Withdrawals are read',
        'hypothetical|Withdrawals without a date · 2 différences',
        'hypothetical|Withdrawals refused · 2 différences',
        'unjudged|Withdrawals from an old run',
      ]);
    });

    it('lists the differences of a scenario in a panel of their own, folded', async () => {
      const document = await proofPage([proven]);

      clickEdge(document, 'ProductWithdrawn');
      const differences = panelOf(document, 'Withdrawals refused').querySelector<HTMLDetailsElement>('.amap-differences')!;
      expect(differences.open).toBe(false);
      expect(differences.querySelector('summary')?.textContent).toBe('2 différences');
      expect(differencesOf(panelOf(document, 'Withdrawals refused'))).toEqual(['status vaut "down" ; catalog envoie "ok"', "reason présent, que catalog n'envoie jamais"]);
      expect(differencesOf(panelOf(document, 'Withdrawals without a date'))).toEqual(['at absent, que catalog envoie toujours', 'count : string ici, number chez catalog']);
    });

    it('keeps open, told again, the scenarios the reader opened, and folds again what they hold', async () => {
      const document = await proofPage([proven]);

      clickEdge(document, 'ProductWithdrawn');
      panelOf(document, 'Withdrawals refused').open = true;
      panelOf(document, 'Withdrawals refused').querySelector<HTMLDetailsElement>('.amap-differences')!.open = true;
      clickEdge(document, 'ProductWithdrawn');
      expect(panelOf(document, 'Withdrawals refused').open).toBe(true);
      expect(panelOf(document, 'Withdrawals refused').querySelector<HTMLDetailsElement>('.amap-differences')!.open).toBe(false);
    });

    it('says in the panel of a scenario without difference what it was fed, and has no panel of differences', async () => {
      const document = await proofPage([proven]);

      clickEdge(document, 'ProductWithdrawn');
      expect(noteOf(panelOf(document, 'Withdrawals are read'))).toBe("reçoit un message de même forme que ceux que catalog publie");
      expect(noteOf(panelOf(document, 'Withdrawals from an old run'))).toBe('pas de message enregistré pour ce scénario');
      expect(panelOf(document, 'Withdrawals are read').querySelector('.amap-differences')).toBeNull();
    });

    it('names the step of a scenario sent the event to prepare it, not to play its reception', async () => {
      const prepared = proof('content', [
        { title: 'Watching a product', useCases: ['Push withdrawals'], status: 'credible', mismatches: [], step: 'given' },
        { title: 'Watching nothing', useCases: ['Push withdrawals'], status: 'hypothetical', mismatches: [{ kind: 'extra', path: 'sku' }], step: 'given' },
      ]);
      const document = await proofPage([prepared]);

      clickEdge(document, 'ProductWithdrawn');
      expect(noteOf(panelOf(document, 'Watching a product'))).toBe("reçoit un message de même forme que ceux que catalog publie · envoyé dans un Given, pour préparer le scénario");
      expect(noteOf(panelOf(document, 'Watching nothing'))).toBe('envoyé dans un Given, pour préparer le scénario');
      expect(panelOf(document, 'Watching nothing').querySelector('summary')?.textContent).toBe('Watching nothing · 1 différence');
      expect(differencesOf(panelOf(document, 'Watching nothing'))).toEqual(["sku présent, que catalog n'envoie jamais"]);
    });

    it('says of a field null on one side only the case one suite tests and the other never meets', async () => {
      const nulls = proof('name', [
        { title: 'Withdrawals are named', useCases: ['Read withdrawals'], status: 'hypothetical', mismatches: [{ kind: 'type', path: 'name', expected: 'null', received: 'string' }] },
        { title: 'Withdrawals without a name', useCases: ['Read withdrawals'], status: 'hypothetical', mismatches: [{ kind: 'type', path: 'name', expected: 'string', received: 'null' }] },
      ]);
      const document = await proofPage([nulls]);

      clickEdge(document, 'ProductWithdrawn');
      expect(differencesOf(panelOf(document, 'Withdrawals are named'))).toEqual(['name : string ici, null chez catalog — ce scénario ne teste pas le cas null que catalog publie']);
      expect(differencesOf(panelOf(document, 'Withdrawals without a name'))).toEqual(['name : null ici, string chez catalog — ce scénario teste un cas null que catalog ne publie pas']);
    });

    it('folds every scenario at first, each on its messages, the fields in question marked on both sides', async () => {
      const document = await proofPage([proven]);
      const shown = () => panelOf(document, 'Withdrawals without a date');
      const marked = (side: string) => Array.from(shown().querySelectorAll(`.${side} pre .differs`)).map((line) => line.textContent?.trim());

      clickEdge(document, 'ProductWithdrawn');
      expect(panels(document).map((panel) => panel.open)).toEqual([false, false, false, false]);
      expect(shown().querySelector('.amap-received pre')?.textContent).toBe('{\n  "type": "ProductWithdrawn",\n  "payload": {\n    "count": "3"\n  }\n}');
      expect(marked('amap-received')).toEqual(['"count": "3"']);
      expect(marked('amap-published')).toEqual(['"at": "now",', '"count": 1']);
      expect(document.querySelectorAll('#amapArrow > .amap-payloads')).toHaveLength(0);
    });

    it('shows in each panel the messages of its own scenario, and nothing received where its scenario recorded none', async () => {
      const document = await proofPage([proven]);

      clickEdge(document, 'ProductWithdrawn');
      expect(panelOf(document, 'Withdrawals are read').querySelector('.amap-received pre')?.textContent).toContain('"today"');
      expect(panelOf(document, 'Withdrawals are read').querySelectorAll('pre .differs')).toHaveLength(0);
      expect(panelOf(document, 'Withdrawals from an old run').querySelector('.amap-received .amap-none-payload')?.textContent).toBe('aucun payload reçu observé');
    });

    it('keeps the scenario opened when the panel is told again', async () => {
      const document = await proofPage([proven]);

      clickEdge(document, 'ProductWithdrawn');
      (panelOf(document, 'Withdrawals are read').querySelector('summary') as HTMLElement).click();
      clickEdge(document, 'ProductWithdrawn');
      expect(panelOf(document, 'Withdrawals without a date').open).toBe(false);
      expect(panelOf(document, 'Withdrawals are read').open).toBe(true);
    });

    it('opens a lone scenario straight away, as a lone call', async () => {
      const document = await proofPage([proof('content', [proven.receivers[0]!])]);

      clickEdge(document, 'ProductWithdrawn');
      expect(panels(document).map((panel) => panel.open)).toEqual([true]);
    });

    it('brings into view the lines of a difference clicked', async () => {
      const document = await proofPage([proven]);
      const scrolled: string[] = [];
      window.HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
        scrolled.push(`${this.closest('.amap-published, .amap-received')?.className}|${this.textContent?.trim()}`);
      };

      clickEdge(document, 'ProductWithdrawn');
      panelOf(document, 'Withdrawals without a date').querySelectorAll<HTMLElement>('.amap-differences li')[1]!.click();
      expect(scrolled).toEqual(['amap-published|"count": 1', 'amap-received|"count": "3"']);
    });

    it('draws apart an arrow joined by name only, and explains it in the key', async () => {
      const document = await proofPage([proof('name', [{ title: 'Withdrawals refused', useCases: ['Refuse withdrawals'], status: 'hypothetical', mismatches: [{ kind: 'extra', path: 'reason' }] }])]);

      expect(document.querySelector('.amap-map .edge[data-event="ProductWithdrawn"]')?.classList.contains('unproven')).toBe(true);
      expect(document.querySelector('.map-legend i.unproven')?.parentElement?.textContent).toBe("lien établi par le seul nom de l'événement, car aucun scénario du récepteur ne reçoit un message de la forme de ceux que publie l'émetteur");
      clickEdge(document, 'ProductWithdrawn');
      expect(rated(document)).toEqual(['Fiabilité du lien : faible', "Méthode : nom de l'événement seulement"]);
      expect(said(document)).toBe("Aucun scénario de api ne reçoit un message de la forme de ce que catalog publie dans ses tests : le lien ne repose que sur le nom de l'événement.");
    });

    it('says on which side messages are missing to compare, and keys no arrow apart', async () => {
      const stale = { ...proof('unjudged', [{ title: 'Withdrawals from an old run', useCases: ['Read withdrawals'], status: 'unjudged', mismatches: [] }]), missing: 'received' as const };
      const document = await proofPage([stale]);

      expect(document.querySelector('.map-legend i.unproven')).toBeNull();
      clickEdge(document, 'ProductWithdrawn');
      expect(rated(document)).toEqual(['Fiabilité du lien : inconnue', "Méthode : nom de l'événement seulement"]);
      expect(said(document)).toBe(
        "Aucun scénario de api n'a de message enregistré dans son dernier run, peut-être plus ancien que ses scénarios : rien à comparer, le lien ne repose que sur le nom de l'événement.",
      );

      const silent = await proofPage([{ ...stale, missing: 'published' }]);
      clickEdge(silent, 'ProductWithdrawn');
      expect(said(silent)).toBe("catalog n'a publié aucun message de cet événement dans son dernier run : rien à comparer, le lien ne repose que sur le nom de l'événement.");
    });

    it('says no more than the name joins an arrow it was given no proof for', async () => {
      const document = await proofPage([]);

      clickEdge(document, 'ProductWithdrawn');
      expect(said(document)).toBe("Rien à comparer : le lien ne repose que sur le nom de l'événement.");
      expect(document.querySelector('#amapArrow .amap-receivers')).toBeNull();
    });
  });

  it('draws the map even where no scenario crosses the services: an event arrow then lights alone, with no scenario under it', async () => {
    const document = await page('', []);

    clickEdge(document, 'ProductWithdrawn');
    expect(Array.from(document.querySelectorAll('.amap-map .edge.path')).map((edge) => edge.getAttribute('data-event'))).toEqual(['ProductWithdrawn']);
    expect(document.querySelector('#amapArrow h3')?.textContent).toBe('ProductWithdrawn');
    expect(document.querySelector('#amapArrow .amap-scenario')).toBeNull();
  });
});

describe('the HTTP arrows of the map, and their scenarios', () => {
  const route = (method: string, path: string, scenarios: string[]) => ({ system: 'catalog', method, path, calls: { count: scenarios.length, scenarios } });
  const withHttp: ApplicationExchanges = {
    ...exchanges,
    http: {
      links: [{ fromService: 'api', toService: 'catalog', routes: [route('GET', '/products/:sku', ['k1'])], suspect: false }],
      outside: [{ fromService: 'api', system: 'payments', routes: [{ ...route('POST', '/refunds', []), system: 'payments' }], sure: true }],
      ambiguous: [],
      spread: [],
      flows: [
        [
          { arrow: 0, route: route('GET', '/products/:sku', ['k1']), useCases: ['Read a product'], depth: 0 },
          { arrow: 1, route: { ...route('POST', '/refunds', []), system: 'payments' }, useCases: [], depth: 1 },
        ],
        [],
      ],
    },
  };
  const callers = [[{ service: 'api', address: 'features/read.feature:7', title: 'A product is read', status: 'passed', routes: ['GET /products/:sku'] }], []];

  const httpPage = () => render({ services, chains, exchanges: withHttp, arrows, callScenarios: callers });
  const click = (document: Document, index: number) => (document.querySelector(`.amap-map .call[data-call="${index}"]`) as HTMLElement).dispatchEvent(new window.Event('click') as unknown as Event);

  it('shows under the call the first scenario of the caller that made it, its Box one click away', async () => {
    const document = await httpPage();

    click(document, 0);
    expect(shown(document)).toBe('A product is read');
    expect(document.querySelector('#amapArrow .amap-others')).toBeNull();
    openBox(document);
    expect(document.querySelector('#amapFrame')?.getAttribute('src')).toBe('service/1?embed=box&scenario=features%2Fread.feature%3A7');
  });

  it('opens a call reached at the keyboard on Space, as on a click', async () => {
    const document = await httpPage();

    (document.querySelector('.amap-map .call[data-call="0"]') as HTMLElement).dispatchEvent(new window.KeyboardEvent('keydown', { key: ' ', bubbles: true }) as unknown as Event);

    expect(shown(document)).toBe('A product is read');
  });

  it('draws who plays the call it shows on its caller, as it does for a chain', async () => {
    const played = [[{ ...callers[0]![0]!, actor: { name: 'shopper', kind: 'human' } }], []];
    const document = await render({ services, chains, exchanges: withHttp, arrows, callScenarios: played });

    click(document, 0);
    expect(document.querySelector('.amap-map .origin-actor .origin-name')?.textContent).toBe('shopper');
    expect(document.querySelector('.amap-map .origin-actor')?.getAttribute('data-kind')).toBe('human');
  });

  it('draws the flow of the clicked call on the map, between the services it goes through', async () => {
    const document = await httpPage();

    click(document, 0);
    expect(Array.from(document.querySelectorAll('.amap-map .call.path')).map((call) => call.getAttribute('data-call'))).toEqual(['0', '1']);
    expect(Array.from(document.querySelectorAll('.amap-map .node.path')).map((node) => node.getAttribute('data-service')).sort()).toEqual(['api', 'catalog']);
    expect(document.querySelectorAll('.amap-map .edge.path')).toHaveLength(0);
  });

  it('follows the flow of the call into the events it leads to, telling them and lighting their arrows', async () => {
    const http = withHttp.http!;
    const flows = [[http.flows[0]![0]!, { fromService: 'catalog', toService: 'api', eventId: 'ProductWithdrawn', useCases: ['Read withdrawals'], depth: 1 }], []];
    const document = await render({ services, chains, exchanges: { ...withHttp, http: { ...http, flows } }, arrows, callScenarios: callers });

    click(document, 0);
    expect(Array.from(document.querySelectorAll('#amapArrow .call-flow li')).map((line) => line.textContent)).toEqual([
      'api → catalog · GET /products/:sku · use case « Read a product »',
      'catalog → api · ProductWithdrawn · use case « Read withdrawals »',
    ]);
    expect(Array.from(document.querySelectorAll('.amap-map .edge.path')).map((edge) => `${edge.getAttribute('data-from')}|${edge.getAttribute('data-event')}`)).toEqual(['catalog|ProductWithdrawn']);
    expect(Array.from(document.querySelectorAll('.amap-map .step-badge')).map((badge) => `${badge.getAttribute('data-of')}|${badge.textContent}`)).toEqual(['call:0|1', 'edge:catalog|ProductWithdrawn|api|2']);
  });

  it('numbers nothing when the flow of the call is only its own routes, which the panel lists without a flow', async () => {
    const http = withHttp.http!;
    const own = (path: string) => ({ arrow: 0, route: route('GET', path, ['k1']), useCases: [], depth: 0 });
    const twoRoutes = { ...http, links: [{ ...http.links[0]!, routes: [route('GET', '/products/:sku', ['k1']), route('GET', '/products', ['k1'])] }], flows: [[own('/products/:sku'), own('/products')], []] };
    const readsAll = [[{ ...callers[0]![0]!, routes: ['GET /products'] }], []];
    const document = await render({ services, chains, exchanges: { ...withHttp, http: twoRoutes }, arrows, callScenarios: readsAll });

    click(document, 0);
    expect(document.querySelector('#amapArrow .call-flow')).toBeNull();
    expect(document.querySelectorAll('.amap-map .step-badge')).toHaveLength(0);
  });

  it('numbers the steps the scenario shown lights from 1, on the map and in the flow the panel lists', async () => {
    const http = withHttp.http!;
    const own = (path: string) => ({ arrow: 0, route: route('GET', path, ['k1']), useCases: [], depth: 0 });
    const told = { ...http, links: [{ ...http.links[0]!, routes: [route('GET', '/products/:sku', ['k1']), route('GET', '/products', ['k1'])] }], flows: [[own('/products/:sku'), own('/products'), { ...http.flows[0]![1]! }], []] };
    const readsAll = [[{ ...callers[0]![0]!, routes: ['GET /products'] }], []];
    const document = await render({ services, chains, exchanges: { ...withHttp, http: told }, arrows, callScenarios: readsAll });

    click(document, 0);
    expect(Array.from(document.querySelectorAll('.amap-map .step-badge')).map((badge) => badge.textContent)).toEqual(['1', '2']);
    expect(Array.from(document.querySelectorAll('#amapArrow .call-flow li')).map((line) => line.getAttribute('data-step'))).toEqual([null, '1', '2']);
  });

  it('numbers nothing when the scenario shown lights a single step of the flow: one number orders nothing', async () => {
    const http = withHttp.http!;
    const own = (path: string) => ({ arrow: 0, route: route('GET', path, ['k1']), useCases: [], depth: 0 });
    const onward = { ...http.flows[0]![1]! };
    const told = { ...http, links: [{ ...http.links[0]!, routes: [route('GET', '/products/:sku', ['k1']), route('GET', '/products', ['k1'])] }], flows: [[own('/products/:sku'), onward, own('/products')], []] };
    const readsAll = [[{ ...callers[0]![0]!, routes: ['GET /products'] }], []];
    const document = await render({ services, chains, exchanges: { ...withHttp, http: told }, arrows, callScenarios: readsAll });

    click(document, 0);
    expect(document.querySelector('#amapArrow .call-flow')).not.toBeNull();
    expect(document.querySelectorAll('.amap-map .step-badge')).toHaveLength(0);
  });

  it('tells on an event arrow what leads to it, from the call that started it, lighting and numbering the path', async () => {
    const http = withHttp.http!;
    const path = [http.flows[0]![0]!, { fromService: 'catalog', toService: 'api', eventId: 'ProductWithdrawn', useCases: ['Read withdrawals'], depth: 1 }];
    const document = await render({ services, chains, exchanges: { ...withHttp, http: { ...http, causes: [[path], []] } }, arrows, callScenarios: callers });

    clickEdge(document, 'ProductWithdrawn');
    expect(document.querySelector('#amapArrow .amap-causes-title')?.textContent).toBe('Ce qui mène à cet événement');
    expect(Array.from(document.querySelectorAll('#amapArrow .amap-causes li')).map((line) => line.textContent)).toEqual([
      'api → catalog · GET /products/:sku · use case « Read a product »',
      'catalog → api · ProductWithdrawn · use case « Read withdrawals »',
    ]);
    expect(document.querySelector('.amap-map .call[data-call="0"]')?.classList.contains('path')).toBe(true);
    expect(Array.from(document.querySelectorAll('.amap-map .step-badge')).map((badge) => `${badge.getAttribute('data-of')}|${badge.textContent}`)).toEqual(['call:0|1', 'edge:catalog|ProductWithdrawn|api|2']);
  });

  it('shows a number once on an arrow two paths take at the same place', async () => {
    const http = withHttp.http!;
    const path = [http.flows[0]![0]!, { fromService: 'catalog', toService: 'api', eventId: 'ProductWithdrawn', useCases: ['Read withdrawals'], depth: 1 }];
    const document = await render({ services, chains, exchanges: { ...withHttp, http: { ...http, causes: [[path, path], []] } }, arrows, callScenarios: callers });

    clickEdge(document, 'ProductWithdrawn');
    expect(Array.from(document.querySelectorAll('.amap-map .step-badge')).map((badge) => badge.textContent)).toEqual(['1', '2']);
  });

  describe('a split arrow on a path, and who starts the path', () => {
    const product = route('GET', '/products/:sku', ['k1']);
    const stock = route('GET', '/stock/:sku', ['k2']);
    const toStock = { arrow: 0, route: stock, useCases: ['Read the stock'], depth: 0 };
    const published = { fromService: 'catalog', toService: 'api', eventId: 'ProductWithdrawn', useCases: ['Read withdrawals'], depth: 1 };
    const twoRoutes = (causes: NonNullable<ApplicationExchanges['http']>['causes']): ApplicationExchanges => ({
      ...withHttp,
      http: { ...withHttp.http!, links: [{ fromService: 'api', toService: 'catalog', routes: [product, stock], suspect: false }], flows: [[{ ...toStock }, published], []], causes },
    });
    const shopperReadsStock = [
      [
        { service: 'api', address: 'features/read.feature:7', title: 'A product is read', status: 'passed', routes: ['GET /products/:sku'] },
        { service: 'api', address: 'features/stock.feature:4', title: 'The stock is read', status: 'passed', routes: ['GET /stock/:sku'], actor: { name: 'shopper', kind: 'human' } },
      ],
      [],
    ];
    const litRoutes = (document: Document) => Array.from(document.querySelectorAll('.amap-map .routes[data-call="0"] .route.path')).map((line) => line.getAttribute('data-route'));

    it('lights beside an arrow the name of the route a path takes on it, not its first route', async () => {
      const document = await render({ services, chains, exchanges: twoRoutes([[[toStock, published]], []]), arrows, callScenarios: shopperReadsStock });

      expect(litRoutes(document)).toEqual([]);
      clickEdge(document, 'ProductWithdrawn');
      expect(litRoutes(document)).toEqual(['GET /stock/:sku']);
      expect(document.querySelector('.amap-map .call[data-call="0"]')?.classList.contains('path')).toBe(true);
    });

    it('draws who starts what leads to an event on the service where the path starts, from the scenario that makes its first call', async () => {
      const document = await render({ services, chains, exchanges: twoRoutes([[[toStock, published]], []]), arrows, callScenarios: shopperReadsStock });

      clickEdge(document, 'ProductWithdrawn');
      expect(document.querySelector('.amap-map .origin-actor .origin-name')?.textContent).toBe('shopper');
    });

    it('numbers a route of the path just before its name', async () => {
      const document = await render({ services, chains, exchanges: twoRoutes([[[toStock, published]], []]), arrows, callScenarios: shopperReadsStock });

      clickEdge(document, 'ProductWithdrawn');
      const badge = document.querySelector('.amap-map .step-badge[data-of="route:0|GET /stock/:sku"]');
      const name = document.querySelector('.amap-map .route[data-route="GET /stock/:sku"] text');
      const rect = badge?.querySelector('rect');

      expect(badge?.textContent).toBe('1');
      expect(Number(rect?.getAttribute('x')) + Number(rect?.getAttribute('width'))).toBeLessThanOrEqual(Number(name?.getAttribute('x')));
    });

    it('puts the route out once the path is no longer shown', async () => {
      const document = await render({ services, chains, exchanges: twoRoutes([[[toStock, published]], []]), arrows, callScenarios: shopperReadsStock });

      clickEdge(document, 'ProductWithdrawn');
      clickEdge(document, 'withdrawalsPushed');
      expect(litRoutes(document)).toEqual([]);
    });
  });

  it('takes the numbers of a path off the map when another arrow is shown', async () => {
    const http = withHttp.http!;
    const flows = [[http.flows[0]![0]!, { fromService: 'catalog', toService: 'api', eventId: 'ProductWithdrawn', useCases: ['Read withdrawals'], depth: 1 }], []];
    const document = await render({ services, chains, exchanges: { ...withHttp, http: { ...http, flows } }, arrows, callScenarios: callers });

    click(document, 0);
    expect(document.querySelectorAll('.amap-map .step-badge').length).toBeGreaterThan(0);
    clickEdge(document, 'withdrawalsPushed');
    expect(document.querySelectorAll('.amap-map .step-badge')).toHaveLength(0);
    clickEdge(document, 'ProductWithdrawn');
    expect(document.querySelectorAll('.amap-map .step-badge')).toHaveLength(0);
  });

  it('tells nothing of what leads to an event arrow it knows no path to', async () => {
    const document = await render({ services, chains, exchanges: withHttp, arrows, callScenarios: callers });

    clickEdge(document, 'ProductWithdrawn');
    expect(document.querySelector('#amapArrow .amap-causes')).toBeNull();
    expect(document.querySelectorAll('.amap-map .step-badge')).toHaveLength(0);
  });

  it('tells under the map the routes of the call, with what the run saw of each', async () => {
    const document = await httpPage();

    click(document, 0);
    expect(document.querySelector('#amapArrow h3')?.textContent).toBe('api → catalog');
    expect(Array.from(document.querySelectorAll('#amapArrow .call-routes li')).map((line) => line.textContent)).toEqual(['GET /products/:sku · 1 appel dans 1 scénario']);
    expect(Array.from(document.querySelectorAll('#amapArrow .call-flow li')).map((line) => line.textContent)).toEqual([
      'api → catalog · GET /products/:sku · use case « Read a product »',
      'api → payments · POST /refunds',
    ]);
  });

  it('says so when no scenario of the caller made the calls', async () => {
    const document = await httpPage();

    click(document, 1);
    expect(document.querySelector('#amapArrow .amap-no-caller')?.textContent).toBe("Aucun scénario de l'appelant n'a fait ces appels pendant le run.");
    expect(Array.from(document.querySelectorAll('#amapArrow .call-routes li')).map((line) => line.textContent)).toEqual(['POST /refunds · jamais appelée pendant le run']);
  });

  it('marks each route of a link by whether the tests of the called service play it, and greys a route never called', async () => {
    const link = {
      fromService: 'api',
      toService: 'catalog',
      routes: [route('GET', '/products/:sku', ['k1']), route('GET', '/stock/:sku', ['k1']), route('DELETE', '/products/:sku', [])],
      unplayed: [{ system: 'catalog', method: 'GET', path: '/stock/:sku' }],
      suspect: false,
    };
    const document = await render({ services, chains, exchanges: { ...withHttp, http: { ...withHttp.http!, links: [link] } }, arrows, callScenarios: callers });

    click(document, 0);
    expect(Array.from(document.querySelectorAll('#amapArrow .call-routes li')).map((line) => `${line.className}|${line.textContent}`)).toEqual([
      'played|GET /products/:sku · 1 appel dans 1 scénario',
      'unplayed|GET /stock/:sku · 1 appel dans 1 scénario',
      'played never|DELETE /products/:sku · jamais appelée pendant le run',
    ]);
  });

  it('marks no route when the run of the called service does not tell which it plays', async () => {
    const document = await httpPage();

    click(document, 0);
    expect(Array.from(document.querySelectorAll('#amapArrow .call-routes li')).map((line) => line.className)).toEqual(['']);
  });

  describe('the requests the caller recorded on a route', () => {
    const refund = { scenario: 'A refund is asked', url: '/refunds/o-7', body: '{"amount":12}', status: 202 };
    const route = (path: string, samples: CallSample[]) => ({ system: 'payments', method: 'POST', path, calls: { count: samples.length, scenarios: ['k1'], samples } });
    const paymentsPage = (...routes: ReturnType<typeof route>[]) =>
      render({
        services,
        chains,
        exchanges: { ...exchanges, http: { links: [], outside: [{ fromService: 'api', system: 'payments', routes, sure: true }], ambiguous: [], spread: [], flows: [[]] } },
        arrows,
        callScenarios: [[]],
      });
    const samplesBox = (document: Document) => document.querySelector('#amapArrow .call-samples')!;
    const titles = (document: Document) => Array.from(samplesBox(document).querySelectorAll('.call-sample > summary')).map((summary) => summary.textContent);
    const pickRoute = (document: Document, text: string) =>
      (Array.from(document.querySelectorAll('#amapArrow .call-routes .call-route')).find((button) => button.textContent === text) as HTMLElement).dispatchEvent(new window.Event('click', { bubbles: true }) as unknown as Event);

    it('keeps the list of routes short, the calls of the route picked shown below it', async () => {
      const capture = { scenario: 'A payment is captured', url: '/captures/o-7', body: '{"amount":12}', status: 201 };
      const document = await paymentsPage(route('/refunds/:order', [refund]), route('/captures/:order', [capture]));

      click(document, 0);
      expect(document.querySelectorAll('#amapArrow .call-routes details')).toHaveLength(0);
      expect(titles(document)).toEqual([]);

      pickRoute(document, 'POST /captures/:order · 1 appel dans 1 scénario');
      expect(document.querySelector('#amapArrow .call-routes')?.nextElementSibling).toBe(samplesBox(document));
      expect(titles(document)).toEqual(['« A payment is captured » · 201']);
      expect(document.querySelector('#amapArrow .call-route.on')?.textContent).toBe('POST /captures/:order · 1 appel dans 1 scénario');
    });

    it('shows the calls of a route straight away when it is the only one recorded', async () => {
      const document = await paymentsPage(route('/refunds/:order', [refund]));

      click(document, 0);
      expect(titles(document)).toEqual(['« A refund is asked » · 202']);
    });

    it('opens a lone call on what the caller sent and what came back', async () => {
      const document = await paymentsPage(route('/refunds/:order', [refund]));

      click(document, 0);
      const call = samplesBox(document).querySelector('.call-sample') as HTMLDetailsElement;
      expect(call.open).toBe(true);
      expect(Array.from(call.querySelectorAll('h4')).map((title) => title.textContent)).toEqual(['Envoyé par api', 'Réponse 202']);
      expect(call.querySelector('.amap-sample-of')?.textContent).toBe('/refunds/o-7');
      expect(call.querySelector('.amap-published pre')?.textContent).toBe('{\n  "amount": 12\n}');
      expect(call.querySelector('.amap-received .amap-none-payload')?.textContent).toBe('aucun corps de réponse');
    });

    it('folds the calls when there are several, each titled by its scenario, a scenario calling twice told call by call', async () => {
      const again = { ...refund, url: '/refunds/o-8', status: 409 };
      const other = { scenario: 'A refund is refused', url: '/refunds/o-9' };
      const document = await paymentsPage(route('/refunds/:order', [refund, again, other]));

      click(document, 0);
      expect(titles(document)).toEqual(['« A refund is asked » · 202 · appel 1', '« A refund is asked » · 409 · appel 2', '« A refund is refused »']);
      expect(Array.from(samplesBox(document).querySelectorAll('.call-sample')).map((call) => (call as HTMLDetailsElement).open)).toEqual([false, false, false]);
    });
  });
});

describe('a service clicked on the map: its links alone', () => {
  const withHttp: ApplicationExchanges = {
    ...exchanges,
    http: {
      links: [{ fromService: 'api', toService: 'catalog', routes: [{ system: 'catalog', method: 'GET', path: '/products/:sku' }], suspect: false }],
      outside: [{ fromService: 'api', system: 'payments', routes: [{ system: 'payments', method: 'POST', path: '/refunds' }], sure: true }],
      ambiguous: [],
      spread: [],
      flows: [[], []],
    },
  };
  const mapPage = () => render({ services, chains, exchanges: withHttp, arrows, callScenarios: [[], []] });
  const clickService = (document: Document, name: string) => (document.querySelector(`.amap-map .node[data-service="${name}"]`) as HTMLElement).dispatchEvent(new window.Event('click') as unknown as Event);
  const lit = (document: Document, selector: string, attribute: string) => Array.from(document.querySelectorAll(`.amap-map ${selector}.path`)).map((element) => element.getAttribute(attribute)).sort();

  it('stands out with the arrows that go in and out of it and the services at their other end, the others dimmed', async () => {
    const document = await mapPage();

    clickService(document, 'api');
    expect(document.querySelector('.amap-map .map')?.classList.contains('focus')).toBe(true);
    expect(lit(document, '.edge', 'data-event')).toEqual(['OrderDeleted', 'ProductWithdrawn', 'withdrawalsPushed']);
    expect(lit(document, '.call', 'data-call')).toEqual(['0', '1']);
    expect(lit(document, '.node', 'data-service')).toEqual(['api', 'catalog', 'front']);
    expect(document.querySelector('.amap-map .node.origin')?.getAttribute('data-service')).toBe('api');
  });

  it('lists its links by what it emits, receives, calls and what calls it, each with its reliability', async () => {
    const document = await mapPage();

    clickService(document, 'api');
    expect(document.querySelector('#amapArrow h3')?.textContent).toBe('api');
    expect(Array.from(document.querySelectorAll('#amapArrow h4')).map((title) => title.textContent)).toEqual(['Émet', 'Reçoit', 'Appelle']);
    expect(Array.from(document.querySelectorAll('#amapArrow .amap-service-link')).map((link) => link.textContent)).toEqual([
      'withdrawalsPushed → front inconnue',
      'OrderDeleted → ? · aucun récepteur testé',
      'ProductWithdrawn ← catalog inconnue',
      '→ catalog moyenne',
      '→ payments API externe',
    ]);
  });

  it('leaves out a service on neither end of an arrow', async () => {
    const document = await mapPage();

    clickService(document, 'front');
    expect(lit(document, '.edge', 'data-event')).toEqual(['withdrawalsPushed']);
    expect(lit(document, '.call', 'data-call')).toEqual([]);
    expect(Array.from(document.querySelectorAll('#amapArrow h4')).map((title) => title.textContent)).toEqual(['Reçoit']);
  });

  it('opens the panel of a link clicked in the list', async () => {
    const document = await mapPage();

    clickService(document, 'api');
    (document.querySelectorAll('#amapArrow .amap-service-link')[3] as HTMLElement).click();
    expect(document.querySelector('#amapArrow h3')?.textContent).toBe('api → catalog');
  });

  it('gives the whole map back when clicked again, or on Escape', async () => {
    const document = await mapPage();

    clickService(document, 'api');
    clickService(document, 'api');
    expect(document.querySelector('.amap-map .map')?.classList.contains('focus')).toBe(false);
    expect((document.querySelector('#amapArrow') as HTMLElement).hidden).toBe(true);
    clickService(document, 'catalog');
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }) as unknown as Event);
    expect(document.querySelectorAll('.amap-map .path')).toHaveLength(0);
  });
});

describe('the way to a clicked event arrow, and not the branches beside it', () => {
  const broadcast: CrossingChain = {
    eventId: 'ProductWithdrawn',
    route: ['catalog', 'api', 'front'],
    events: ['ProductWithdrawn', 'withdrawalsPushed', 'OrderDeleted'],
    hops: [
      { fromService: 'catalog', toService: 'api', eventId: 'ProductWithdrawn' },
      { fromService: 'api', toService: 'front', eventId: 'withdrawalsPushed' },
      { fromService: 'catalog', toService: 'front', eventId: 'ProductWithdrawn' },
    ],
    tree: [{ hop: 0, onward: [{ hop: 1, onward: [] }] }, { hop: 2, onward: [] }],
    shape: { service: 'catalog', onward: [{ service: 'api', onward: [{ service: 'front', onward: [] }] }, { service: 'front', onward: [] }] },
    loose: false,
    scenarios: [{ service: 'catalog', address: 'features/publish.feature:3', title: 'Withdrawals are published', status: 'passed' }],
  };
  const fanned: ApplicationExchanges = { ...exchanges, edges: [...exchanges.edges, { eventId: 'ProductWithdrawn', fromService: 'catalog', toService: 'front', toScenarios: 1 }] };
  const lit = (document: Document) => Array.from(document.querySelectorAll('.amap-map .edge.path')).map((edge) => `${edge.getAttribute('data-from')} → ${edge.getAttribute('data-to')}`).sort();

  it('lights the arrows that lead to it and those it leads on to, never a sibling branch', async () => {
    const document = await render({ services, chains: [broadcast], exchanges: fanned, arrows });

    clickEdge(document, 'withdrawalsPushed');
    expect(lit(document)).toEqual(['api → front', 'catalog → api']);
    (document.querySelector('.amap-map .edge[data-from="catalog"][data-to="front"]') as HTMLElement).dispatchEvent(new window.Event('click') as unknown as Event);
    expect(lit(document)).toEqual(['catalog → front']);
  });

  it('lights the trunk of an event with any of its branches, its name being theirs', async () => {
    const document = await render({ services, chains: [broadcast], exchanges: fanned, arrows });

    clickEdge(document, 'withdrawalsPushed');
    expect(document.querySelector('.amap-map .trunk[data-event="ProductWithdrawn"]')?.classList.contains('path')).toBe(true);
  });

  it('dims the trunk again once an HTTP arrow is shown', async () => {
    const withCall: ApplicationExchanges = {
      ...fanned,
      http: { links: [{ fromService: 'front', toService: 'api', routes: [{ system: 'api', method: 'GET', path: '/products' }], suspect: false }], outside: [], ambiguous: [], spread: [], flows: [[]] },
    };
    const document = await render({ services, chains: [broadcast], exchanges: withCall, arrows, callScenarios: [[]] });

    clickEdge(document, 'withdrawalsPushed');
    (document.querySelector('.amap-map .call[data-call="0"]') as HTMLElement).dispatchEvent(new window.Event('click') as unknown as Event);
    expect(document.querySelector('.amap-map .trunk[data-event="ProductWithdrawn"]')?.classList.contains('path')).toBe(false);
  });

  it('lists, on a click on the trunk, each receiver of the event with its own reliability, one click from its panel', async () => {
    const document = await render({ services, chains: [broadcast], exchanges: fanned, arrows });

    (document.querySelector('.amap-map .trunk[data-event="ProductWithdrawn"]') as HTMLElement).dispatchEvent(new window.Event('click') as unknown as Event);
    expect(document.querySelector('#amapArrow h3')?.textContent).toBe('ProductWithdrawn');
    expect(document.querySelector('#amapArrow > p')?.textContent).toBe("catalog émet cet événement vers 2 services de l'application ; chaque branche a sa propre fiabilité.");
    expect(lit(document)).toEqual(['catalog → api', 'catalog → front']);
    const links = Array.from(document.querySelectorAll('#amapArrow .amap-service-link'));
    expect(links.map((link) => link.textContent)).toEqual(['ProductWithdrawn → api inconnue', 'ProductWithdrawn → front inconnue']);
    (links[1] as HTMLElement).click();
    expect(lit(document)).toEqual(['catalog → front']);
  });

  it('lights all the chain from its first arrow, whose way is the whole chain', async () => {
    const document = await render({ services, chains: [broadcast], exchanges: fanned, arrows });

    (document.querySelector('.amap-map .edge[data-from="catalog"][data-to="api"]') as HTMLElement).dispatchEvent(new window.Event('click') as unknown as Event);
    expect(lit(document)).toEqual(['api → front', 'catalog → api']);
  });
});

describe('the events that come from outside the application', () => {
  const fromOutside: ApplicationExchanges = {
    ...exchanges,
    services: exchanges.services.map((service) => (service.name === 'front' ? { ...service, front: true as const } : service)),
    incoming: [
      { toService: 'catalog', producer: 'pricing', eventIds: ['PriceChanged', 'PriceDropped'] },
      { toService: 'front', eventIds: ['SessionExpired'] },
    ],
  };
  const outsidePage = () => render({ services, chains, exchanges: fromOutside, arrows, application: 'Acme' });
  const clickIncoming = (document: Document, index: number) => (document.querySelector(`.amap-map .incoming[data-incoming="${index}"]`) as HTMLElement).dispatchEvent(new window.Event('click') as unknown as Event);
  const paragraphs = (document: Document) => Array.from(document.querySelectorAll('#amapArrow > p')).map((line) => line.textContent);

  it('tells, of an arrow from outside, the events its receiver gets that the application never emits, and the emitter it declares', async () => {
    const document = await outsidePage();

    clickIncoming(document, 0);
    expect(document.querySelector('#amapArrow h3')?.textContent).toBe('pricing → catalog');
    expect(paragraphs(document)).toEqual([
      "catalog reçoit ces événements ; aucun service de l'application ne les émet dans ses tests.",
      "Leur émetteur, tel que catalog le déclare : pricing ; aucun service de l'application ne porte ce nom.",
    ]);
    expect(Array.from(document.querySelectorAll('#amapArrow .call-routes li')).map((line) => line.textContent)).toEqual(['PriceChanged', 'PriceDropped']);
    expect(Array.from(document.querySelectorAll('.amap-map .node.path')).map((node) => node.getAttribute('data-service'))).toEqual(['catalog']);
  });

  it('says the map knows of no tested emitter in the application, never that the event comes from outside it', async () => {
    const document = await outsidePage();

    expect(Array.from(document.querySelectorAll('.map-legend span')).map((item) => item.textContent)).toContain('événement reçu sans émetteur testé dans Acme');
    expect(document.querySelector('.amap-map .incoming title')?.textContent).toBe('Reçu sans émetteur testé dans Acme');
  });

  it('says when no emitter is declared, and that a front gets them by push', async () => {
    const document = await outsidePage();

    clickIncoming(document, 1);
    expect(document.querySelector('#amapArrow h3')?.textContent).toBe('? → front');
    expect(paragraphs(document).slice(1)).toEqual(['front ne déclare pas leur émetteur.', "front est un front : ils lui arrivent par push, jamais d'un bus."]);
  });

  it('lists them with what a clicked service receives, one click from their panel', async () => {
    const document = await outsidePage();

    (document.querySelector('.amap-map .node[data-service="catalog"]') as HTMLElement).dispatchEvent(new window.Event('click') as unknown as Event);
    const links = Array.from(document.querySelectorAll('#amapArrow .amap-service-link'));
    expect(links.map((link) => link.textContent)).toContain('PriceChanged, PriceDropped ← pricing sans émetteur testé');
    (links.find((link) => link.textContent?.startsWith('PriceChanged')) as HTMLElement).click();
    expect(document.querySelector('#amapArrow h3')?.textContent).toBe('pricing → catalog');
  });

  it('says a chain started by an event its front receives is started by a push', async () => {
    const [first] = chains;
    const pushed: CrossingChain = { ...first!, scenarios: first!.scenarios.map((scenario) => (scenario.received === undefined ? scenario : { ...scenario, received: { ...scenario.received, push: true as const } })) };
    const document = await page('', [pushed, chains[1]!]);

    clickEdge(document, 'ProductWithdrawn');
    (document.querySelectorAll('#amapArrow .amap-sc')[1] as HTMLElement).click();
    expect(document.querySelector('.amap-map .origin-actor .origin-name')?.textContent).toBe('🔌 reçoit le push ProductAdded');
  });
});

describe('the flow of the scenario shown, not of the whole arrow', () => {
  const route = (system: string, method: string, path: string, scenarios: string[]) => ({ system, method, path, calls: { count: scenarios.length, scenarios } });
  const withFlow: ApplicationExchanges = {
    ...exchanges,
    http: {
      links: [
        { fromService: 'front', toService: 'catalog', routes: [route('catalog', 'POST', '/reviews', ['k1']), route('catalog', 'GET', '/categories', ['k2'])], suspect: false },
        { fromService: 'catalog', toService: 'api', routes: [route('api', 'GET', '/me', [])], suspect: false },
      ],
      outside: [],
      ambiguous: [],
      spread: [],
      flows: [
        [
          { arrow: 0, route: route('catalog', 'POST', '/reviews', ['k1']), useCases: ['Review a product'], depth: 0 },
          { arrow: 1, route: route('api', 'GET', '/me', []), useCases: ['Read my account'], depth: 1 },
          { arrow: 0, route: route('catalog', 'GET', '/categories', ['k2']), useCases: ['Browse a category'], depth: 0 },
        ],
        [],
      ],
    },
  };
  const callers = [
    [
      { service: 'front', address: 'features/browse.feature:3', title: 'A category is browsed', status: 'passed', routes: ['GET /categories'] },
      { service: 'front', address: 'features/review.feature:9', title: 'A product is reviewed', status: 'passed', routes: ['POST /reviews'] },
    ],
    [],
  ];

  const flowPage = (callScenarios = callers) => render({ services, chains, exchanges: withFlow, arrows, callScenarios });
  const lit = (document: Document) => Array.from(document.querySelectorAll('.amap-map .call.path')).map((call) => call.getAttribute('data-call'));
  const steps = (document: Document, state: string) => Array.from(document.querySelectorAll(`#amapArrow .call-flow li.${state}`)).map((step) => step.textContent);

  it('lights only the routes the shown scenario called, and what they lead to', async () => {
    const document = await flowPage();

    (document.querySelector('.amap-map .call[data-call="0"]') as HTMLElement).dispatchEvent(new window.Event('click') as unknown as Event);
    expect(shown(document)).toBe('A category is browsed');
    expect(lit(document)).toEqual(['0']);
    expect(steps(document, 'lit')).toEqual(['front → catalog · GET /categories · use case « Browse a category »']);

    (Array.from(document.querySelectorAll('#amapArrow .amap-sc')).find((row) => row.textContent?.includes('A product is reviewed')) as HTMLElement).click();
    expect(lit(document)).toEqual(['0', '1']);
    expect(steps(document, 'lit')).toEqual(['front → catalog · POST /reviews · use case « Review a product »', 'catalog → api · GET /me · use case « Read my account »']);
  });

  it('lights beside the clicked arrow only the routes the shown scenario called, the map folded back by a second click on one', async () => {
    const document = await flowPage();
    const routes = (state: string) => Array.from(document.querySelectorAll(`.amap-map .routes[data-call="0"] .route${state}`)).map((line) => line.getAttribute('data-route'));

    (document.querySelector('.amap-map .call[data-call="0"]') as HTMLElement).dispatchEvent(new window.Event('click') as unknown as Event);
    expect(routes('.path')).toEqual(['GET /categories']);

    (document.querySelector('.amap-map .route[data-route="POST /reviews"]') as HTMLElement).dispatchEvent(new window.Event('click') as unknown as Event);
    expect(shown(document)).toBe('A product is reviewed');
    expect(routes('.path')).toEqual(['POST /reviews']);

    (document.querySelector('.amap-map .route[data-route="POST /reviews"]') as HTMLElement).dispatchEvent(new window.Event('click') as unknown as Event);
    expect(routes('.path')).toEqual([]);
    expect(document.querySelectorAll('.amap-map .call.path')).toHaveLength(0);
    expect(document.getElementById('amapArrow')?.hidden).toBe(true);
  });

  it('recalls over the Box the route chosen, after its arrow', async () => {
    const document = await flowPage();

    (document.querySelector('.amap-map .call[data-call="0"]') as HTMLElement).dispatchEvent(new window.Event('click') as unknown as Event);
    (document.querySelector('.amap-map .route[data-route="POST /reviews"]') as HTMLElement).dispatchEvent(new window.Event('click') as unknown as Event);
    openBox(document);
    expect(document.getElementById('amapFrom')?.textContent).toBe('front → catalog · POST /reviews');
  });

  it('lights the chosen route alone, even when the scenario it shows called others on the same arrow', async () => {
    const browsingThenReviewing = { service: 'front', address: 'features/review.feature:9', title: 'A product is browsed then reviewed', status: 'passed', routes: ['GET /categories', 'POST /reviews'] };
    const document = await flowPage([[browsingThenReviewing], []]);
    const routes = (state: string) => Array.from(document.querySelectorAll(`.amap-map .routes[data-call="0"] .route${state}`)).map((line) => line.getAttribute('data-route'));

    (document.querySelector('.amap-map .call[data-call="0"]') as HTMLElement).dispatchEvent(new window.Event('click') as unknown as Event);
    (document.querySelector('.amap-map .route[data-route="POST /reviews"]') as HTMLElement).dispatchEvent(new window.Event('click') as unknown as Event);
    expect(shown(document)).toBe('A product is browsed then reviewed');
    expect(routes('.path')).toEqual(['POST /reviews']);
    expect(steps(document, 'lit')).toEqual(['front → catalog · POST /reviews · use case « Review a product »', 'catalog → api · GET /me · use case « Read my account »']);

    (document.querySelector('.amap-map .route[data-route="GET /categories"]') as HTMLElement).dispatchEvent(new window.Event('click') as unknown as Event);
    expect(routes('.path')).toEqual(['GET /categories']);
  });
});

describe('the links of the map, filtered by their nature', () => {
  const both: ApplicationExchanges = {
    ...exchanges,
    http: {
      links: [{ fromService: 'api', toService: 'catalog', routes: [{ system: 'catalog', method: 'GET', path: '/products/:sku' }], suspect: false }],
      outside: [{ fromService: 'api', system: 'payments', routes: [{ system: 'payments', method: 'POST', path: '/refunds' }], sure: true }],
      ambiguous: [],
      spread: [],
      flows: [[], []],
    },
  };
  const view = { services, chains, exchanges: both, arrows, callScenarios: [[], []] };
  const switchOf = (document: Document) => Array.from(document.querySelectorAll('.amap-kinds button')).map((button) => `${button.textContent}${button.getAttribute('aria-pressed') === 'true' ? ' ✓' : ''}`);
  const pick = (document: Document, kind: string) => (document.querySelector(`.amap-kinds button[data-kind="${kind}"]`) as HTMLElement).click();
  const showing = (document: Document) => document.getElementById('amapBoard')?.getAttribute('data-showing');

  it('offers all the links, the HTTP calls or the events, each with how many arrows it shows, all at first', async () => {
    const document = await render(view);

    expect(switchOf(document)).toEqual(['Tous ✓', 'HTTP · 2', 'Événements · 3']);
    expect(showing(document)).toBe('all');
  });

  it('offers no choice on a map whose links are all of one nature', async () => {
    expect((await page()).querySelector('.amap-kinds')).toBeNull();
  });

  it('shows the nature picked, and tells each service whether it has links of that nature', async () => {
    const document = await render(view);

    pick(document, 'http');

    expect(showing(document)).toBe('http');
    expect(switchOf(document)).toEqual(['Tous', 'HTTP · 2 ✓', 'Événements · 3']);
    expect(Array.from(document.querySelectorAll('.amap-map .node')).map((node) => `${node.getAttribute('data-service')}: ${node.getAttribute('data-links')}`)).toEqual([
      'catalog: event http',
      'api: event http',
      'front: event',
    ]);
  });

  it('folds the panel of an arrow the nature picked hides, and keeps the one it shows', async () => {
    const document = await render(view);

    clickEdge(document, 'ProductWithdrawn');
    pick(document, 'event');
    expect(document.getElementById('amapArrow')?.hidden).toBe(false);

    pick(document, 'http');
    expect(document.getElementById('amapArrow')?.hidden).toBe(true);
  });

  it('keeps the nature picked for this map in the browser, and comes back to all without it', async () => {
    window = new Window({ url: 'http://localhost/applications/Marketplace/' });
    Object.assign(window, { fetch: () => new Promise(() => undefined) });
    window.localStorage.setItem('amap-kind:/applications/Marketplace/', 'event');
    window.document.write(mapPageOf(view));
    await window.happyDOM.waitUntilComplete();
    const document = window.document as unknown as Document;

    expect(showing(document)).toBe('event');
    pick(document, 'http');
    expect(window.localStorage.getItem('amap-kind:/applications/Marketplace/')).toBe('http');
  });

  it('marks each entry of the legend with the nature it explains', async () => {
    const document = await render(view);

    expect(Array.from(document.querySelectorAll('.map-legend > span')).map((entry) => entry.getAttribute('data-kind') ?? '-')).toEqual(['event', 'event', 'http', 'http']);
  });
});

describe('the names of the arrows, stacked beside them', () => {
  it('shows the same as its arrow when a name is clicked', async () => {
    const byName = await page();
    const name = byName.querySelector('.amap-map .edge[data-event="ProductWithdrawn"] text') as HTMLElement;
    name.dispatchEvent(new window.Event('click', { bubbles: true }) as unknown as Event);
    const fromName = byName.getElementById('amapArrow')?.innerHTML;

    const byArrow = await page();
    clickEdge(byArrow, 'ProductWithdrawn');

    expect(fromName).toBe(byArrow.getElementById('amapArrow')?.innerHTML);
    expect(shown(byName)).toBe('Withdrawals are published');
  });
});

describe('the key of the map, over it on demand', () => {
  const legend = (document: Document) => document.getElementById('amapLegend') as HTMLElement;
  const legendButton = (document: Document) => document.getElementById('amapLegendButton') as HTMLElement;

  it('waits behind its button, and folds when asked again', async () => {
    const document = await page();

    expect(legend(document).hidden).toBe(true);
    expect(legend(document).parentElement?.classList.contains('amap-map')).toBe(true);
    legendButton(document).click();
    expect(legend(document).hidden).toBe(false);
    expect(legendButton(document).getAttribute('aria-pressed')).toBe('true');
    legendButton(document).click();
    expect(legend(document).hidden).toBe(true);
  });

  it('folds on Escape once the side panel is put away, and a click on it keeps the panel', async () => {
    const document = await page();
    clickEdge(document, 'ProductWithdrawn');
    legendButton(document).click();

    legend(document).dispatchEvent(new window.Event('click', { bubbles: true }) as unknown as Event);
    expect((document.getElementById('amapArrow') as HTMLElement).hidden).toBe(false);
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }) as unknown as Event);
    expect((document.getElementById('amapArrow') as HTMLElement).hidden).toBe(true);
    expect(legend(document).hidden).toBe(false);
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }) as unknown as Event);
    expect(legend(document).hidden).toBe(true);
  });
});

describe('the side panel, shown only once something of the map is clicked', () => {
  const board = (document: Document) => document.getElementById('amapBoard')!;
  const opened = (document: Document) => board(document).classList.contains('amap-sided') && !(document.getElementById('amapArrow') as HTMLElement).hidden;

  it('leaves the whole width to the map until an element is clicked', async () => {
    const document = await page();

    expect(opened(document)).toBe(false);
    clickEdge(document, 'ProductWithdrawn');
    expect(opened(document)).toBe(true);
  });

  it('closes by its own close button, the path it showed put out', async () => {
    const document = await page();

    clickEdge(document, 'ProductWithdrawn');
    (document.querySelector('#amapBoard .amap-side-close') as HTMLElement).click();
    expect(opened(document)).toBe(false);
    expect(document.querySelectorAll('.amap-map .path')).toHaveLength(0);
  });

  const box = (left: number, top: number, width: number, height: number) => () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top }) as DOMRect;
  const canvasMove = (document: Document) => (document.getElementById('amapCanvas') as HTMLElement).style.transform;

  it('moves the map only as far as what a click lit needs to come into view, hidden elements left out', async () => {
    const document = await page();
    (document.querySelector('.amap-map') as HTMLElement).getBoundingClientRect = box(0, 0, 800, 600);
    const catalog = document.querySelector('.amap-map .node[data-service="catalog"]') as HTMLElement;
    catalog.getBoundingClientRect = box(900, 100, 160, 50);

    catalog.dispatchEvent(new window.Event('click') as unknown as Event);
    expect(canvasMove(document)).toBe('translate(-284px,0px) scale(1)');
  });

  it('brings a new click into view while the panel is already open', async () => {
    const document = await page();
    clickEdge(document, 'ProductWithdrawn');
    (document.querySelector('.amap-map') as HTMLElement).getBoundingClientRect = box(0, 0, 800, 600);
    const catalog = document.querySelector('.amap-map .node[data-service="catalog"]') as HTMLElement;
    catalog.getBoundingClientRect = box(900, 100, 160, 50);

    catalog.dispatchEvent(new window.Event('click') as unknown as Event);
    expect(canvasMove(document)).toBe('translate(-284px,0px) scale(1)');
  });

  it('measures where the map is going, not where a glide still draws it', async () => {
    const document = await page();
    (document.querySelector('.amap-map') as HTMLElement).getBoundingClientRect = box(0, 0, 800, 600);
    (document.getElementById('amapCanvas') as HTMLElement).getBoundingClientRect = box(-300, 0, 2000, 600);
    const catalog = document.querySelector('.amap-map .node[data-service="catalog"]') as HTMLElement;
    catalog.getBoundingClientRect = box(600, 100, 160, 50);

    catalog.dispatchEvent(new window.Event('click') as unknown as Event);
    expect(canvasMove(document)).toBe('translate(-284px,0px) scale(1)');
  });

  it('brings the clicked element to the middle when what it lit cannot fit in the frame', async () => {
    const document = await page();
    (document.querySelector('.amap-map') as HTMLElement).getBoundingClientRect = box(0, 0, 800, 600);
    const catalog = document.querySelector('.amap-map .node[data-service="catalog"]') as HTMLElement;
    catalog.getBoundingClientRect = box(900, 100, 160, 50);
    (document.querySelector('.amap-map .edge[data-event="ProductWithdrawn"]') as HTMLElement).getBoundingClientRect = box(100, 100, 1200, 300);

    catalog.dispatchEvent(new window.Event('click') as unknown as Event);
    expect(canvasMove(document)).toBe('translate(-580px,0px) scale(1)');
  });

  it('glides the map to keep what a click lit in view, rather than jumping there', async () => {
    const document = await page();
    const box = (left: number, top: number, width: number, height: number) => () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top }) as DOMRect;
    (document.querySelector('.amap-map') as HTMLElement).getBoundingClientRect = box(0, 0, 800, 600);
    const catalog = document.querySelector('.amap-map .node[data-service="catalog"]') as HTMLElement;
    catalog.getBoundingClientRect = box(900, 100, 160, 50);

    catalog.dispatchEvent(new window.Event('click') as unknown as Event);
    expect((document.getElementById('amapCanvas') as HTMLElement).style.transform).not.toBe('translate(0px,0px) scale(1)');
    expect(document.getElementById('amapCanvas')?.classList.contains('amap-glide')).toBe(true);
  });

  it('closes on Escape', async () => {
    const document = await page();

    clickEdge(document, 'ProductWithdrawn');
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }) as unknown as Event);
    expect(opened(document)).toBe(false);
  });

  it('closes on a click on the bare map, and stays open on a click on an arrow', async () => {
    const document = await page();

    clickEdge(document, 'ProductWithdrawn');
    (document.querySelector('.amap-map .edge[data-event="withdrawalsPushed"]') as HTMLElement).dispatchEvent(new window.Event('click', { bubbles: true }) as unknown as Event);
    expect(opened(document)).toBe(true);
    (document.querySelector('.amap-map svg.map') as HTMLElement).dispatchEvent(new window.Event('click', { bubbles: true }) as unknown as Event);
    expect(opened(document)).toBe(false);
  });
});

describe('the holes of the map, listed on demand by kind, each one click from its arrow', () => {
  const read = { system: 'api', method: 'GET', path: '/orders/:id' };
  const cancel = { system: 'api', method: 'DELETE', path: '/orders/:id' };
  const price = { method: 'POST', path: '/products/{sku}/price', scenarios: ['features/price.feature:4|A price is set', 'features/price.feature:12|A negative price is refused', 'features/price.feature:13|A negative price is refused'] };
  const holed: ApplicationExchanges = {
    ...exchanges,
    http: {
      links: [{ fromService: 'front', toService: 'api', routes: [read, cancel], suspect: false, unplayed: [cancel] }],
      outside: [],
      ambiguous: [],
      spread: [],
      flows: [[]],
      uncalled: [{ toService: 'catalog', routes: [price] }],
    },
  };
  const holedPage = () => render({ services, chains, exchanges: holed, arrows });
  const holesButton = (document: Document) => document.getElementById('amapHolesButton') as HTMLElement | null;
  const holes = (document: Document) => Array.from(document.querySelectorAll('#amapArrow .amap-hole'));
  const clickHole = (document: Document, index: number) => (holes(document)[index] as HTMLElement).click();

  it('counts the holes on a button, which lists them in the panel, grouped by kind', async () => {
    const document = await holedPage();

    expect(holesButton(document)?.textContent).toBe('3 trous');
    holesButton(document)!.click();
    expect(document.querySelector('#amapArrow h3')?.textContent).toBe("Ce qu'aucun test ne joue encore");
    expect(Array.from(document.querySelectorAll('#amapArrow h4')).map((heading) => heading.textContent)).toEqual([
      "Événements émis sans récepteur testé · 1",
      'Routes appelées, jamais jouées par les tests du service appelé · 1',
      "Routes jouées pour un service, sans appelant testé · 1",
    ]);
    expect(holes(document).map((hole) => hole.textContent)).toEqual(['OrderDeleted ← api', 'DELETE /orders/:id · front → api', 'POST /products/{sku}/price → catalog']);
  });

  it('shows no button on a map without holes', async () => {
    const document = await render({ services, chains, exchanges: { ...exchanges, loose: [] }, arrows });

    expect(holesButton(document)).toBeNull();
  });

  it('lights the arrow of a hole clicked, the list kept in the panel with that hole marked', async () => {
    const document = await holedPage();

    holesButton(document)!.click();
    clickHole(document, 0);
    expect(document.querySelector('.amap-map .edge[data-event="OrderDeleted"]')?.classList.contains('path')).toBe(true);
    expect(document.querySelector('#amapArrow h3')?.textContent).toBe("Ce qu'aucun test ne joue encore");
    expect(holes(document).map((hole) => hole.getAttribute('aria-current'))).toEqual(['true', null, null]);
    expect(holesButton(document)?.getAttribute('aria-pressed')).toBe('true');

    clickHole(document, 1);
    expect(document.querySelector('.amap-map .call[data-call="0"]')?.classList.contains('path')).toBe(true);
    expect(document.querySelector('.amap-map .edge[data-event="OrderDeleted"]')?.classList.contains('path')).toBe(false);
    clickHole(document, 2);
    expect(document.querySelector('.amap-map .uncalled[data-uncalled="0"]')?.classList.contains('path')).toBe(true);
    expect(holes(document).map((hole) => hole.getAttribute('aria-current'))).toEqual([null, null, 'true']);
  });

  it('brings the arrow of a hole clicked to the middle of the map, gliding there, at the same scale', async () => {
    const document = await holedPage();
    const box = (left: number, top: number, width: number, height: number) => () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top }) as DOMRect;
    (document.querySelector('.amap-map') as HTMLElement).getBoundingClientRect = box(0, 0, 800, 600);
    (document.querySelector('.amap-map .uncalled[data-uncalled="0"]') as HTMLElement).getBoundingClientRect = box(700, 500, 60, 40);
    const canvas = document.getElementById('amapCanvas') as HTMLElement;
    const before = canvas.style.transform;

    holesButton(document)!.click();
    clickHole(document, 2);
    expect(before).toMatch(/^translate\(0px,0px\) scale\(1\)$/);
    expect(canvas.style.transform).toBe('translate(-330px,-220px) scale(1)');
    expect(canvas.classList.contains('amap-glide')).toBe(true);
  });

  it('stands above the map, beside the choice of nature, apart from the buttons that move the map', async () => {
    const document = await holedPage();

    expect(document.querySelector('#amapBoard .amap-bar #amapHolesButton')).not.toBeNull();
    expect(document.querySelector('#amapBoard .amap-bar .amap-kinds')).not.toBeNull();
    expect(document.querySelector('.amap-zoom #amapHolesButton')).toBeNull();
  });

  it('counts and lists only the holes of the nature shown, out of them all, and hides when that nature has none', async () => {
    const document = await holedPage();
    const pick = (kind: string) => (document.querySelector(`.amap-kinds button[data-kind="${kind}"]`) as HTMLElement).click();

    pick('http');
    expect(holesButton(document)?.textContent).toBe('2 trous sur 3');
    holesButton(document)!.click();
    expect(holes(document).map((hole) => hole.textContent)).toEqual(['DELETE /orders/:id · front → api', 'POST /products/{sku}/price → catalog']);
    pick('event');
    expect(holesButton(document)?.textContent).toBe('1 trou sur 3');
    expect(holes(document).map((hole) => hole.textContent)).toEqual(['OrderDeleted ← api']);
    clickHole(document, 0);
    expect(document.querySelector('.amap-map .edge[data-event="OrderDeleted"]')?.classList.contains('path')).toBe(true);
    pick('all');
    expect(holesButton(document)?.textContent).toBe('3 trous');
  });

  it('keeps the arrow of a route with no caller when HTTP is shown', async () => {
    const document = await holedPage();

    (document.querySelector('.amap-map .uncalled[data-uncalled="0"]') as HTMLElement).dispatchEvent(new window.Event('click') as unknown as Event);
    (document.querySelector('.amap-kinds button[data-kind="http"]') as HTMLElement).click();
    expect(document.querySelector('#amapArrow h3')?.textContent).toBe('? → catalog');
  });

  it('tells, of a route no service calls, the service that plays it for a service, and that its caller may be outside the application', async () => {
    const document = await holedPage();

    (document.querySelector('.amap-map .uncalled[data-uncalled="0"]') as HTMLElement).dispatchEvent(new window.Event('click') as unknown as Event);
    expect(document.querySelector('#amapArrow h3')?.textContent).toBe('? → catalog');
    expect(Array.from(document.querySelectorAll('#amapArrow > p')).map((line) => line.textContent)).toEqual([
      "catalog joue ces routes dans ses tests avec un service pour acteur. Aucun service de l'application ne les appelle dans ses tests.",
      "Leur appelant est peut-être hors de l'application, ou pas encore testé.",
    ]);
    expect(Array.from(document.querySelectorAll('#amapArrow .amap-uncalled-routes > li > code')).map((line) => line.textContent)).toEqual(['POST /products/{sku}/price']);
    expect(Array.from(document.querySelectorAll('#amapArrow .amap-uncalled-routes li li')).map((line) => line.textContent)).toEqual(['A price is set', 'A negative price is refused ×2']);
    expect(document.querySelector('.amap-map .uncalled[data-uncalled="0"]')?.classList.contains('path')).toBe(true);
    expect(Array.from(document.querySelectorAll('.amap-map .node.path')).map((node) => node.getAttribute('data-service'))).toEqual(['catalog']);
  });
});

describe('the holes of a nature that has none', () => {
  it('hides the button while that nature is shown', async () => {
    const httpOnly: ApplicationExchanges = {
      ...exchanges,
      loose: [],
      http: { links: [{ fromService: 'api', toService: 'catalog', routes: [{ system: 'catalog', method: 'GET', path: '/products/:sku' }], suspect: false }], outside: [], ambiguous: [], spread: [], flows: [[]], uncalled: [{ toService: 'catalog', routes: [{ method: 'POST', path: '/prices', scenarios: ['p.feature:2|A price is set'] }] }] },
    };
    const document = await render({ services, chains, exchanges: httpOnly, arrows, callScenarios: [[]] });

    (document.querySelector('.amap-kinds button[data-kind="event"]') as HTMLElement).click();
    expect((document.getElementById('amapHolesButton') as HTMLElement).hidden).toBe(true);
  });
});

describe('the map of an application of one service, exchanging with no other project', () => {
  const alone = (more: Partial<ApplicationExchanges>): ApplicationMapView => ({
    services: [{ project: project('orders'), index: 0 }],
    chains: [],
    exchanges: { services: [{ name: 'orders', measured: true, emits: 0, receives: 1 }], edges: [], loose: [], ...more },
    arrows: [],
  });
  const saysNothingGoes = (document: Document) => (document.getElementById('exchanges')?.textContent ?? '').includes('Aucun événement ni appel HTTP');

  it('draws the routes it plays for a caller no service shows, instead of saying nothing goes between its services', async () => {
    const document = await render(
      alone({ http: { links: [], outside: [], ambiguous: [], spread: [], flows: [], uncalled: [{ toService: 'orders', routes: [{ method: 'GET', path: '/orders', scenarios: [] }] }] } }),
    );

    expect(saysNothingGoes(document)).toBe(false);
    expect(document.querySelector('.amap-map .map')).not.toBeNull();
  });

  it('draws the events it receives from outside, instead of saying nothing goes between its services', async () => {
    const document = await render(alone({ incoming: [{ toService: 'orders', eventIds: ['PaymentCaptured'] }] }));

    expect(saysNothingGoes(document)).toBe(false);
    expect(document.querySelector('.amap-map .map')).not.toBeNull();
  });
});
