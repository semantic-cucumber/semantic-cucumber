import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ApplicationExchanges } from '../../../../../src/model/judgements/application/application-exchanges';
import { mapPageOf } from '../home/map-page';

const placedOnce = { count: 1, scenarios: ['place.feature:3|Places an order'] };
const exchanges: ApplicationExchanges = {
  services: [
    { name: 'storefront', measured: true, emits: 0, receives: 0, front: true },
    { name: 'orders', measured: true, emits: 2, receives: 0 },
    { name: 'shipping', measured: true, emits: 0, receives: 1 },
  ],
  edges: [{ eventId: 'OrderConfirmed', fromService: 'orders', toService: 'shipping', toScenarios: 1 }],
  loose: [{ eventId: 'OrderArchived', fromService: 'orders' }],
  http: {
    links: [
      {
        fromService: 'storefront',
        toService: 'orders',
        routes: [
          { system: 'orders', method: 'POST', path: '/orders', calls: placedOnce },
          { system: 'orders', method: 'DELETE', path: '/orders/:id', calls: { count: 0, scenarios: [] } },
        ],
        suspect: false,
        unplayed: [{ system: 'orders', method: 'DELETE', path: '/orders/:id' }],
      },
    ],
    outside: [],
    ambiguous: [],
    spread: [],
    flows: [[]],
  },
};

const MAP_ADDRESS = 'http://localhost/applications/Shop/';
const MAP_PAGE = mapPageOf({ services: [], chains: [], exchanges, arrows: [], application: 'Shop' }, { locale: 'en' });

let browser: Browser;
let page: Page;

beforeAll(async () => {
  browser = await chromium.launch();
}, 30_000);

afterAll(async () => {
  await browser?.close();
});

// Served at an address as the server serves it: the page's scripts read their location.
async function openMapPage(): Promise<void> {
  await page.route('http://localhost/**', (route) =>
    route.request().url() === MAP_ADDRESS ? route.fulfill({ contentType: 'text/html', body: MAP_PAGE }) : route.fulfill({ status: 404 }),
  );
  await page.goto(MAP_ADDRESS);
  await page.waitForSelector('#amapCanvas svg.map');
}

beforeEach(async () => {
  await page?.close();
  page = await browser.newPage();
  await openMapPage();
});

interface MapState {
  readonly restDimmed: boolean;
  readonly lit: readonly string[];
  readonly startingPoints: readonly string[];
  readonly panelShown: boolean;
  readonly panelText: string;
  readonly panelBesideMap: boolean;
}

function mapState(): Promise<MapState> {
  return page.evaluate(() => {
    const describeMapElement = (element: Element): string => {
      if (element.classList.contains('node')) return `service ${element.getAttribute('data-service')}`;
      if (element.classList.contains('edge')) return `event ${element.getAttribute('data-event')}`;
      if (element.classList.contains('call')) return `call ${element.getAttribute('data-from')} → ${element.getAttribute('data-to')}`;
      if (element.classList.contains('route')) return `route ${element.getAttribute('data-route')}`;
      throw new Error(`A lit element of no known kind: ${element.outerHTML.slice(0, 120)}`);
    };
    const panel = document.getElementById('amapArrow') as HTMLElement;
    return {
      restDimmed: document.querySelector('svg.map')!.classList.contains('focus'),
      lit: Array.from(document.querySelectorAll('svg.map .path'), describeMapElement).sort(),
      startingPoints: Array.from(document.querySelectorAll('svg.map .origin'), describeMapElement),
      panelShown: !panel.hidden,
      panelText: panel.innerText,
      panelBesideMap: document.getElementById('amapBoard')!.classList.contains('amap-sided'),
    };
  });
}

const serviceNode = (name: string) => page.locator(`svg.map .node[data-service="${name}"]`);
const unplayedRoute = () => page.locator('svg.map .route', { hasText: 'DELETE /orders/:id' });

const WHOLE_MAP: Partial<MapState> = { restDimmed: false, lit: [], startingPoints: [], panelShown: false, panelBesideMap: false };

describe('the gestures of an application map, in a browser', () => {
  it('lights the arrows in and out of a clicked service and the services at their other end, and opens its panel', async () => {
    await serviceNode('orders').click();

    const state = await mapState();
    expect(state).toMatchObject({
      restDimmed: true,
      lit: ['call storefront → orders', 'event OrderArchived', 'event OrderConfirmed', 'service orders', 'service shipping', 'service storefront'],
      startingPoints: ['service orders'],
      panelShown: true,
      panelBesideMap: true,
    });
    expect(state.panelText).toContain('OrderConfirmed');
    expect(state.panelText).toContain('shipping');
    expect(state.panelText).toContain('storefront');
  });

  it('puts the whole map back when the same service is clicked again', async () => {
    await serviceNode('orders').click();
    await serviceNode('orders').click();

    expect(await mapState()).toMatchObject(WHOLE_MAP);
  });

  it('lights only an event no service is tested receiving, and its emitter, when its arrow is clicked', async () => {
    await page.locator('svg.map .edge.loose[data-event="OrderArchived"]').click();

    const state = await mapState();
    expect(state).toMatchObject({ restDimmed: true, lit: ['event OrderArchived', 'service orders'], startingPoints: [], panelShown: true });
    expect(state.panelText).toContain('OrderArchived');
  });

  it('opens the panel of its call when a route is clicked, lit from the caller', async () => {
    await unplayedRoute().click();

    const state = await mapState();
    expect(state).toMatchObject({
      restDimmed: true,
      lit: ['call storefront → orders', 'service orders', 'service storefront'],
      startingPoints: ['service storefront'],
      panelShown: true,
    });
    expect(state.panelText).toContain('DELETE /orders/:id');
  });

  it('puts the whole map back when the same route is clicked again', async () => {
    await unplayedRoute().click();
    await unplayedRoute().click();

    expect(await mapState()).toMatchObject(WHOLE_MAP);
  });

  it('turns off what is lit and folds the panel on a click on the bare map', async () => {
    await serviceNode('orders').click();
    const canvas = (await page.locator('#amapCanvas').boundingBox())!;
    const point = { x: canvas.x + 3, y: canvas.y + 3 };
    const elementUnderThePoint = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest('svg.map .node, svg.map .edge, svg.map .call, svg.map .route')?.outerHTML ?? null,
      point,
    );

    await page.mouse.click(point.x, point.y);

    expect(elementUnderThePoint).toBeNull();
    expect(await mapState()).toMatchObject(WHOLE_MAP);
  });

  it('turns off what is lit and folds the panel on Escape', async () => {
    await serviceNode('orders').click();

    await page.keyboard.press('Escape');

    expect(await mapState()).toMatchObject(WHOLE_MAP);
  });

  const drawingTransform = () => page.locator('#amapCanvas').evaluate((canvas) => (canvas as HTMLElement).style.transform);
  const scaleOf = (transform: string): number => Number(/scale\(([^)]+)\)/.exec(transform)![1]);

  it('enlarges the drawing with the zoom in button, and brings it back with the zoom out one', async () => {
    const shownScale = scaleOf(await drawingTransform());

    await page.locator('[data-zoom="in"]').click();
    const zoomedIn = scaleOf(await drawingTransform());
    await page.locator('[data-zoom="out"]').click();
    const zoomedOut = scaleOf(await drawingTransform());

    expect(zoomedIn).toBeGreaterThan(shownScale);
    expect(zoomedOut).toBeCloseTo(shownScale);
  });

  it('fits the drawing back as it was first shown', async () => {
    const shown = await drawingTransform();
    await page.locator('[data-zoom="in"]').click();

    await page.locator('[data-zoom="fit"]').click();

    expect(await drawingTransform()).toBe(shown);
  });
});
