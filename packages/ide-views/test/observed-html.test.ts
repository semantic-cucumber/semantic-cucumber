import { describe, expect, it } from 'vitest';
import type { ComposerObservation, ObservedItem } from '@semantic-cucumber/cucumber/lsp-protocol';

import { renderBadge, renderObservedBand, renderBandItems, type ObservedTexts } from '../src/observed-html';

const texts: ObservedTexts = { heading: 'What the act touched: drop each on a Then', systemToName: 'system to name', allPlaced: 'Everything the act touched is placed', running: 'Running the scenario…', blocking: 'decisions left', proposed: 'proposals to confirm', served: 'answered {count} calls of the act', newThen: 'Drop an effect here for a new Then', newGiven: 'Drop an input here for a new Given', detach: 'Detach from this step' };

const item = (fields: Partial<ObservedItem> & Pick<ObservedItem, 'id' | 'family' | 'title' | 'verb'>): ObservedItem => ({ fields: [], decisions: 0, proposals: 0, ...fields });

const MOCK = item({
  id: '1:0',
  family: 'api',
  title: 'POST /carrier/internal/orders/o-1042/labels',
  verb: 'answers',
  fields: [
    { name: 'orderId', value: 'o-1042', word: 'o-1042', checked: true },
    { name: 'productSku', value: 'sku-1', checked: false },
  ],
  route: { observed: '/carrier/internal/orders/o-1042/labels', proposed: '/carrier/internal/orders/:orderId/labels' },
  operation: 'createLabels',
  decisions: 1,
  proposals: 3,
});
const ROW = item({ id: '3:0', family: 'db', title: 'checkout · created', verb: 'createdIn', system: { key: 'db:orders', part: 'checkout' } });
const MESSAGE = item({ id: '3:1', family: 'messages', title: 'orders.checkout', verb: 'sent' });

const OBSERVATION: ComposerObservation = {
  placed: [{ line: 4, fromBackground: true, items: [MOCK] }],
  unplaced: [
    { family: 'db', label: 'Databases', items: [ROW] },
    { family: 'messages', label: 'Messages', items: [MESSAGE] },
  ],
};

describe('what a run observed, in the band between the Box and the scenario', () => {
  it('offers to run the scenario when nothing was observed yet, its words the server’s', () => {
    expect(renderObservedBand({ observe: { label: 'Run this scenario to see what it touches' } }, texts, false)).toContain(
      '<button type="button" class="action primary" data-observe>Run this scenario to see what it touches</button>',
    );
  });

  it('says the scenario is running instead of offering it twice', () => {
    const html = renderObservedBand({ observe: { label: 'Run this scenario to see what it touches' } }, texts, true);
    expect(html).toContain('Running the scenario…');
    expect(html).not.toContain('data-observe');
  });

  it('is empty when there is neither an observation nor a run to offer', () => {
    expect(renderObservedBand({}, texts, false)).toBe('');
  });

  it('ranges what the act touched by family, each item draggable by its id', () => {
    const html = renderObservedBand({ observation: OBSERVATION }, texts, false);
    expect(html).toContain('<div class="observed-heading"><i class="codicon codicon-chevron-down"></i> What the act touched: drop each on a Then</div>');
    expect(html.indexOf('Databases')).toBeLessThan(html.indexOf('Messages'));
    expect(html).toContain('<div class="observed-item" draggable="true" data-item="3:0"');
    expect(html).toContain('<div class="observed-item" draggable="true" data-item="3:1"');
  });

  it('is a place to drop an item back, and says so once everything is placed', () => {
    const html = renderObservedBand({ observation: { placed: [], unplaced: [] } }, texts, false);
    expect(html).toContain('data-unassign');
    expect(html).toContain('Everything the act touched is placed');
  });
});

describe('an observed item', () => {
  const [html = ''] = renderBandItems([MOCK], texts);
  const [declared = ''] = renderBandItems([ROW], texts);

  it('names what it is and the verb its change reads as', () => {
    expect(html).toContain('<span class="observed-title">POST /carrier/internal/orders/o-1042/labels</span>');
    expect(html).toContain('<span class="observed-verb">answers</span>');
  });

  it('names its declared system, or says the system is still to name', () => {
    expect(declared).toContain('<span class="observed-system">db:orders · checkout</span>');
    expect(html).toContain('<span class="observed-system missing">system to name</span>');
  });

  it('shows each field tied to a word of the step, the others only counted', () => {
    expect(html).toContain('<li class="tied">orderId ← o-1042</li>');
    expect(html).not.toContain('productSku');
    expect(html).toContain('<li class="more">+1</li>');
  });

  it('shows the route and the operation proposed', () => {
    expect(html).toContain('<div class="observed-route">/carrier/internal/orders/:orderId/labels</div>');
    expect(html).toContain('<div class="observed-operation">createLabels</div>');
  });

  it('escapes what the run saw', () => {
    const [escaped = ''] = renderBandItems([item({ id: '0:0', family: 'api', title: 'GET /<script>', verb: 'requested' })], texts);
    expect(escaped).toContain('GET /&#60;script&#62;');
  });
});

describe('the badge of a box', () => {
  it('counts what blocks writing the step, and dots what is left to confirm', () => {
    expect(renderBadge({ blocking: 2, proposed: 3 }, texts)).toBe('<span class="badges"><span class="badge blocking" title="decisions left">2</span><span class="badge proposed" title="proposals to confirm"></span></span>');
    expect(renderBadge({ blocking: 0, proposed: 1 }, texts)).toBe('<span class="badges"><span class="badge proposed" title="proposals to confirm"></span></span>');
  });

  it('is nothing once nothing is left', () => {
    expect(renderBadge({ blocking: 0, proposed: 0 }, texts)).toBe('');
    expect(renderBadge(undefined, texts)).toBe('');
  });
});

describe('what the act read, apart from its effects', () => {
  const realm = item({ id: '3:2', family: 'api', title: 'GET wiremock:8080/realms/shop', verb: 'requested' });

  it('folds the reads no step set up under their own heading, still draggable', () => {
    const html = renderObservedBand({ observation: { placed: [], unplaced: [], reads: { label: 'Read by the act, set up outside the scenario', items: [realm] } } }, texts, false);
    expect(html).toContain('<details class="observed-reads"><summary>Read by the act, set up outside the scenario (1)</summary>');
    expect(html).toContain('<div class="observed-item" draggable="true" data-item="3:2"');
  });

  it('says on a mock a Given posted how many calls of the act it answered', () => {
    const [html = ''] = renderBandItems([{ ...MOCK, served: 2 }], texts);
    expect(html).toContain('<div class="observed-served">answered 2 calls of the act</div>');
  });

  it('says nothing of the calls a mock answered when it answered none', () => {
    const [html = ''] = renderBandItems([MOCK], texts);
    expect(html).not.toContain('observed-served');
  });
});

