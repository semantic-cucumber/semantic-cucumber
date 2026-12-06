import { describe, expect, it } from 'vitest';

import { childText, drawnElements, embeddedJson } from './page-markup';

const node =
  '<g class="node partial" data-element="n0" data-service="@demo-shop/inventory" data-links="event http" transform="translate(555,474)"><title data-shown="board.drawing.nodes.0.said">@demo-shop/inventory</title><rect width="190" height="54"/><text class="node-name" x="12" y="20">inventory</text><g class="node-front" transform="translate(168,6)"><title>A front</title></g></g>';
const edge =
  '<g class="edge" data-element="e2" data-edge="2" data-event="StockShortage" data-from="@demo-shop/inventory" data-to="@demo-shop/notifications" tabindex="0" role="button"><path d="M602,528 L602,775" marker-end="url(#arrow)"/><path class="hit" d="M602,528 L602,775"/><text x="497" y="616" data-shown="board.drawing.arrows.2.label">StockShortage</text></g>';

describe('the elements a page draws', () => {
  it('are read by their attributes, whatever their order and the attributes added around them', () => {
    const [box] = drawnElements(node, 'g', 'node');

    expect(box?.classes).toEqual(['node', 'partial']);
    expect(box?.attributes['data-service']).toBe('@demo-shop/inventory');
    expect(box?.attributes['transform']).toBe('translate(555,474)');
  });

  it('hold what they contain down to their own closing tag, a nested element of the same tag included', () => {
    const [box] = drawnElements(`${node}${edge}`, 'g', 'node');

    expect(box?.body).toContain('class="node-front"');
    expect(box?.body).not.toContain('data-edge');
  });

  it('are only those whose first class is the one asked for', () => {
    expect(drawnElements(node, 'g', 'node').map((element) => element.classes)).toEqual([['node', 'partial']]);
    expect(drawnElements(`${node}${edge}`, 'g', 'edge').map((element) => element.attributes['data-event'])).toEqual(['StockShortage']);
  });

  it('give their attributes and texts unescaped', () => {
    const [element] = drawnElements('<g class="source" data-name="a &amp; b"><text>&lt;outside&gt;</text></g>', 'g', 'source');

    expect(element?.attributes['data-name']).toBe('a & b');
    expect(childText(element!.body, 'text')).toBe('<outside>');
  });
});

describe('the text of a child element', () => {
  it('is the first child of that tag, an attribute of the guard on it or not', () => {
    const [box] = drawnElements(node, 'g', 'node');

    expect(childText(box!.body, 'title')).toBe('@demo-shop/inventory');
    expect(childText(drawnElements(edge, 'g', 'edge')[0]!.body, 'text')).toBe('StockShortage');
  });

  it('is the one carrying the class asked for', () => {
    const [box] = drawnElements(node, 'g', 'node');

    expect(childText(box!.body, 'text', 'node-name')).toBe('inventory');
  });

  it('is nothing when no such child is drawn', () => {
    expect(childText('<path d="M0,0"/>', 'text')).toBeUndefined();
  });
});

describe('the JSON a page embeds in a script', () => {
  it('is found by the id of its script, whatever the attributes before it', () => {
    expect(embeddedJson('<script type="application/json" data-view id="deskView">{"a":"\\u003c/script>"}</script>', 'deskView')).toEqual({ a: '</script>' });
  });

  it('says what the server answered when the page embeds no such script', () => {
    expect(() => embeddedJson('Unknown application.', 'deskView')).toThrow('Unknown application.');
  });
});
