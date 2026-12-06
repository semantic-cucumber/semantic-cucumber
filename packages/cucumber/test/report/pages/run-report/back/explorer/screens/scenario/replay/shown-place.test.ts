// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { drawingNodeOf, shownPlaceOf } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/replay/shown-place';

type Box = { x: number; y: number; width: number; height: number };
const NOTHING: Box = { x: 0, y: 0, width: 0, height: 0 };

/** A rebuilt page, each element drawing the box its `data-box` gives (happy-dom lays nothing out). */
function rebuilt(html: string): void {
  document.body.innerHTML = html;
  for (const element of Array.from(document.body.querySelectorAll('*'))) {
    const [x, y, width, height] = (element.getAttribute('data-box') ?? '0 0 0 0').split(' ').map(Number);
    element.getBoundingClientRect = () => ({ x, y, width, height }) as DOMRect;
  }
}

const node = (selector: string) => document.querySelector(selector);

describe('where the replay marks an element', () => {
  it('is the rebuilt element, when it draws a box', () => {
    rebuilt('<div id="row" data-box="0 100 1152 72"></div>');

    expect(shownPlaceOf(node('#row'), { x: 5, y: 5, width: 10, height: 10 })).toEqual({ rect: { x: 0, y: 100, width: 1152, height: 72 }, unseen: false });
  });

  it('is measured on the rebuilt page as the capture measured it, so that it follows the page as it scrolls', () => {
    rebuilt('<app-order-row id="host"></app-order-row>');
    const measure = (element: Element) => (element.id === 'host' ? { x: 0, y: 346, width: 1152, height: 72 } : NOTHING);

    expect(shownPlaceOf(node('#host'), { x: 0, y: 704, width: 1152, height: 72 }, measure)).toEqual({ rect: { x: 0, y: 346, width: 1152, height: 72 }, unseen: false });
  });

  it('is the box the capture drew from its children, when the rebuilt element is in display: contents', () => {
    rebuilt('<app-order-row id="host"></app-order-row>');

    expect(shownPlaceOf(node('#host'), { x: 0, y: 100, width: 1152, height: 72 })).toEqual({ rect: { x: 0, y: 100, width: 1152, height: 72 }, unseen: false });
  });

  it('is the first ancestor that shows, marked unseen, when neither the element nor its capture drew anything', () => {
    rebuilt('<header data-box="0 0 1280 86"><nav><a id="link">Shop</a></nav></header>');

    expect(shownPlaceOf(node('#link'), NOTHING)).toEqual({ rect: { x: 0, y: 0, width: 1280, height: 86 }, unseen: true });
  });

  it('is the captured box when the element is gone from the rebuilt page', () => {
    expect(shownPlaceOf(null, { x: 10, y: 20, width: 30, height: 40 })).toEqual({ rect: { x: 10, y: 20, width: 30, height: 40 }, unseen: false });
  });

  it('is nowhere when nothing that shows is left to mark', () => {
    rebuilt('<a id="link">Shop</a>');

    expect(shownPlaceOf(null, NOTHING)).toBeNull();
    expect(shownPlaceOf(null, undefined)).toBeNull();
  });
});

describe('what the replay scrolls to bring an element on screen', () => {
  it('is the element itself, when it draws a box', () => {
    rebuilt('<div id="row" data-box="0 100 1152 72"></div>');

    expect(drawingNodeOf(node('#row')!)).toBe(node('#row'));
  });

  it('is the first of its descendants that draws in the flow, when it draws none: a host cannot be scrolled to', () => {
    rebuilt(`<app-hint id="host"><div id="tip" style="position: fixed" data-box="600 500 150 80"></div>
      <app-order-cell><button id="count" data-box="817 704 16 32"></button></app-order-cell></app-hint>`);

    expect(drawingNodeOf(node('#host')!)).toBe(node('#count'));
  });

  it('skips what the capture leaves out: a tooltip out of the flow and what it holds, a hidden element, a label moved off screen', () => {
    rebuilt(`<app-hint id="host">
      <div style="position: absolute"><span data-box="600 500 150 20">Two parcels</span></div>
      <div style="visibility: hidden" data-box="0 650 1152 20">closed</div>
      <span style="position: absolute"><b data-box="-10000 0 1 1">for screen readers</b></span>
      <button id="count" data-box="817 704 16 32"></button></app-hint>`);

    expect(drawingNodeOf(node('#host')!)).toBe(node('#count'));
  });

  it('is the element itself when nothing in it draws', () => {
    rebuilt('<nav id="hidden"><a>Shop</a></nav>');

    expect(drawingNodeOf(node('#hidden')!)).toBe(node('#hidden'));
  });

  it('is the element itself once its page is taken down: a replay may move on before it scrolls', () => {
    const takenDown = { ownerDocument: { defaultView: null }, getBoundingClientRect: () => NOTHING };
    const host = { ...takenDown, children: [takenDown] } as unknown as Element;

    expect(drawingNodeOf(host)).toBe(host);
  });
});
