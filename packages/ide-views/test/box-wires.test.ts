// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { boxScale, httpWireKind, outputWireKind, returnWireKind } from '../src/scripts/box-geometry';
import { startBox } from '../src/scripts/box-on-page';

const cardOf = (...classes: string[]) => ({ classList: { contains: (name: string) => classes.includes(name) } });

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
  document.body.className = '';
});

describe('the size of the Box in its view', () => {
  it('keeps a Box that fits at its size, centred', () => {
    expect(boxScale(1200, 900)).toEqual({ scale: 1, origin: 'top center', marginRight: '', marginLeft: '' });
  });

  it('shrinks a Box wider than its view from its left edge: shrunk around its centre, a Box held at the left ran past the right edge', () => {
    expect(boxScale(875, 1000)).toEqual({ scale: 0.875, origin: 'top left', marginRight: '-125px', marginLeft: '0' });
  });

  it('shrinks a Box no further than it stays readable, the rest of it reached by scrolling within its frame', () => {
    expect(boxScale(300, 1000)).toEqual({ scale: 0.75, origin: 'top left', marginRight: '-250px', marginLeft: '0' });
  });
});

describe('the wires of the Box', () => {
  it('draws the wire back to the actor failed when the act got a status the scenario did not expect', () => {
    expect(httpWireKind(cardOf('unexpected'))).toBe('ko');
    expect(httpWireKind(cardOf())).toBe('call');
    expect(httpWireKind(null)).toBe('call');
  });

  it('draws an output failed, faded when not produced, unchecked, or plain', () => {
    expect(outputWireKind(cardOf('failed', 'notProduced'))).toBe('ko');
    expect(outputWireKind(cardOf('notProduced'))).toBe('faded');
    expect(outputWireKind(cardOf('absence'))).toBe('faded');
    expect(outputWireKind(cardOf('undefined'))).toBe('faded');
    expect(outputWireKind(cardOf('unchecked'))).toBe('unchecked');
    expect(outputWireKind(cardOf())).toBe('out');
  });

  it('draws the answer of a dependency down as failed, any other faded', () => {
    expect(returnWireKind(cardOf('return', 'down'))).toBe('ko');
    expect(returnWireKind(cardOf('return'))).toBe('faded');
  });
});

describe('the hand that scrolls the Box', () => {
  function boxPage() {
    vi.stubGlobal('ResizeObserver', class { observe() {} });
    document.body.innerHTML = '<div class="viewport"><div id="stage"><button type="button">Box</button><span class="card-name">orders</span></div></div>';
    startBox();
  }

  it('grabs the Box anywhere but on what a click or a drag acts on, and lets it go', () => {
    boxPage();

    document.querySelector('.card-name')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    expect(document.body.classList.contains('panning')).toBe(true);
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    expect(document.body.classList.contains('panning')).toBe(false);

    document.querySelector('button')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    expect(document.body.classList.contains('panning')).toBe(false);
  });

  it('scrolls the Box by as much as the hand moves, the other way', () => {
    boxPage();
    const scroller = document.scrollingElement as HTMLElement;
    scroller.scrollLeft = 0;

    document.querySelector('.card-name')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 100, clientY: 100 }));
    document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 60, clientY: 100 }));

    expect(scroller.scrollLeft).toBe(40);
  });
});
