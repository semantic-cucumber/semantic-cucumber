import { describe, expect, it } from 'vitest';

import { eventArrows, eventTrunks, externalApiBoxes, httpArrows, incomingArrows, mapBoxes, sourceBoxes } from './map-markup';

// Pieces of the map of demo-shop as the server drew it on 10/11, the attributes of the gestures and of the guard included.
const map = [
  '<g class="node partial" data-element="n0" data-service="@demo-shop/orders" data-links="event http" transform="translate(555,474)"><title data-shown="board.drawing.nodes.0.said">@demo-shop/orders · played 11 of its 32 scenarios</title><rect width="190" height="54"/></g>',
  '<g class="node partner" data-element="n1" data-service="@demo-shop/catalog" data-links="http" transform="translate(40,900)"><title data-shown="board.drawing.nodes.1.said">@demo-shop/catalog: outside this application (demo-shop), exchanges with it</title><rect width="190" height="54"/><text class="node-name" x="12" y="20">catalog</text><text class="node-sub" x="12" y="36" data-shown="board.drawing.nodes.1.sub">catalog-team</text></g>',
  '<g class="edge" data-element="e2" data-edge="2" data-event="StockShortage" data-from="@demo-shop/inventory" data-to="@demo-shop/notifications" tabindex="0" role="button"><path d="M602,528 L602,775" marker-end="url(#arrow)"/><path class="hit" d="M602,528 L602,775"/><text x="497" y="616" data-shown="board.drawing.arrows.2.label">StockShortage</text></g>',
  '<g class="edge loose" data-element="e3" data-edge="3" data-event="PriceChanged" data-from="@demo-shop/catalog" tabindex="0" role="button"><path d="M1,1"/><path class="hit" d="M1,1"/></g>',
  '<g class="trunk" data-element="t0" data-trunk="0" data-from="@demo-shop/inventory" data-event="OrderConfirmed" tabindex="0" role="button"><path class="hit" d="M650,529 L650,557"/><text x="654" y="542">OrderConfirmed</text></g>',
  '<g class="call link" data-element="c0" data-call="0" data-from="@demo-shop/orders" data-to="@demo-shop/catalog" tabindex="0" role="button"><path d="M549,337"/><path class="hit" d="M549,337"/></g>',
  '<g class="call external" data-element="c1" data-call="1" data-from="@demo-shop/shipping" data-system="carrier" tabindex="0" role="button"><path d="M1,1"/><path class="hit" d="M1,1"/></g><g class="api" transform="translate(885,936)"><rect width="62.8" height="22"/><text class="call-out" x="9" y="15" data-shown="board.drawing.calls.1.api">carrier</text></g>',
  '<g class="call ambiguous" data-element="c2" data-call="2" data-from="@demo-shop/orders" data-candidates="@demo-shop/inventory,@demo-shop/catalog" tabindex="0" role="button"><path d="M1,1"/></g>',
  '<g class="incoming" data-element="i0" data-incoming="0" data-to="@demo-shop/notifications" data-producer="customers" tabindex="0" role="button"><title data-shown="board.drawing.incoming.0.title">Received without a tested emitter in demo-shop</title><path d="M1,1"/></g>',
  '<g class="source" transform="translate(1059,64)"><rect width="75.6" height="22"/><text x="9" y="15" data-shown="board.drawing.sources.0">customers</text></g>',
].join('');

describe('the map of an application, as its page draws it', () => {
  it('draws each service as a box, with its classes, its tooltip, what it says under its name and where it stands', () => {
    expect(mapBoxes(map)).toEqual([
      { service: '@demo-shop/orders', classes: ['node', 'partial'], title: '@demo-shop/orders · played 11 of its 32 scenarios', sub: '', x: 555, y: 474 },
      { service: '@demo-shop/catalog', classes: ['node', 'partner'], title: '@demo-shop/catalog: outside this application (demo-shop), exchanges with it', sub: 'catalog-team', x: 40, y: 900 },
    ]);
  });

  it('draws the event arrows, to their receiver and with their label when they have them', () => {
    expect(eventArrows(map)).toEqual([
      { eventId: 'StockShortage', from: '@demo-shop/inventory', to: '@demo-shop/notifications', label: 'StockShortage' },
      { eventId: 'PriceChanged', from: '@demo-shop/catalog' },
    ]);
  });

  it('draws a trunk as its emitter and its event', () => {
    expect(eventTrunks(map)).toEqual(['@demo-shop/inventory|OrderConfirmed']);
  });

  it('draws the HTTP arrows with their kind and their index in the data of the map', () => {
    expect(httpArrows(map)).toEqual([
      { kind: 'link', index: 0, from: '@demo-shop/orders', to: '@demo-shop/catalog' },
      { kind: 'external', index: 1, from: '@demo-shop/shipping', system: 'carrier' },
      { kind: 'ambiguous', index: 2, from: '@demo-shop/orders', candidates: ['@demo-shop/inventory', '@demo-shop/catalog'] },
    ]);
  });

  it('draws what comes from outside: the arrows, their senders and the APIs called', () => {
    expect(incomingArrows(map)).toEqual([{ index: 0, to: '@demo-shop/notifications', producer: 'customers' }]);
    expect(sourceBoxes(map)).toEqual([{ classes: ['source'], label: 'customers', x: 1059, y: 64 }]);
    expect(externalApiBoxes(map)).toEqual([{ classes: ['api'], label: 'carrier', x: 885, y: 936 }]);
  });
});
