// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { ELEMENT_BOX_SOURCE } from '../src/element-box';

type Box = { x: number; y: number; width: number; height: number };
const boxOf = new Function(`return (${ELEMENT_BOX_SOURCE})`)() as (element: Element) => Box;

const EMPTY: Box = { x: 0, y: 0, width: 0, height: 0 };

/** happy-dom lays nothing out: each element draws the box its `data-box` gives, a text the one of its parent's `data-text`. */
function page(html: string): void {
  document.body.innerHTML = html;
  for (const element of Array.from(document.body.querySelectorAll('*'))) {
    const [x, y, width, height] = (element.getAttribute('data-box') ?? '0 0 0 0').split(' ').map(Number);
    element.getBoundingClientRect = () => ({ x, y, width, height }) as DOMRect;
  }
  const createRange = document.createRange.bind(document);
  document.createRange = () => {
    let text: Node | null = null;
    const range = createRange();
    range.selectNodeContents = (node: Node) => { text = node; };
    range.getClientRects = () => {
      const given = text?.parentElement?.getAttribute('data-text');
      if (!given) return [] as unknown as DOMRectList;
      const [x, y, width, height] = given.split(' ').map(Number);
      return [{ x, y, width, height }] as unknown as DOMRectList;
    };
    return range;
  };
}

const element = (selector: string) => document.querySelector(selector)!;

afterEach(() => { document.body.innerHTML = ''; });

describe('the box an element shows', () => {
  it('is its own box when it draws one', () => {
    page('<div id="row" data-box="10 20 300 40">Desk lamp</div>');

    expect(boxOf(element('#row'))).toEqual({ x: 10, y: 20, width: 300, height: 40 });
  });

  it('is the union of what its children draw when it is in display: contents', () => {
    page(`<app-order-row id="host" style="display: contents">
      <div data-box="0 100 1152 36"></div><div data-box="0 136 1152 36"></div>
    </app-order-row>`);

    expect(boxOf(element('#host'))).toEqual({ x: 0, y: 100, width: 1152, height: 72 });
  });

  it('reads a child in display: contents the same way, and the text it holds, hosts nested in hosts', () => {
    page(`<app-order-row id="host" style="display: contents" data-text="300 105 80 20">
      <app-hint style="display: contents"><button data-box="40 100 200 30"></button></app-hint>3 lamps</app-order-row>`);

    expect(boxOf(element('#host'))).toEqual({ x: 40, y: 100, width: 340, height: 30 });
  });

  it('leaves out an open tooltip, fixed elsewhere, while another child draws', () => {
    page(`<app-hint id="host" style="display: contents">
      <button data-box="40 100 200 30"></button>
      <div style="position: fixed" data-box="600 500 150 80">This order ships in two parcels</div>
    </app-hint>`);

    expect(boxOf(element('#host'))).toEqual({ x: 40, y: 100, width: 200, height: 30 });
  });

  it('keeps the empty box of an element that draws nothing', () => {
    page(`<nav id="hidden" style="display: none"><a data-box="0 0 0 0">Shop</a></nav>
      <app-hint id="host" style="display: contents"><div style="display: none"></div></app-hint>`);

    expect(boxOf(element('#hidden'))).toEqual(EMPTY);
    expect(boxOf(element('#host'))).toEqual(EMPTY);
  });

  it('keeps the box of an element laid out with no height, without reading what it clips', () => {
    page('<div id="folded" data-box="0 200 1280 0"><p data-box="0 200 1280 40">Folded</p></div>');

    expect(boxOf(element('#folded'))).toEqual({ x: 0, y: 200, width: 1280, height: 0 });
  });

  it('keeps its own box, without measuring further, once its page is taken down: a replay may move on before a measure', () => {
    const takenDown = { ownerDocument: { defaultView: null }, childNodes: [], getBoundingClientRect: () => EMPTY } as unknown as Element;

    expect(boxOf(takenDown)).toEqual(EMPTY);
  });
});
