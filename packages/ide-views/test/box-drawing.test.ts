// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { horizontalCurve, returnLanes, verticalCurve, type Bounds } from '../src/scripts/box-geometry';
import { drawBox } from '../src/scripts/box-wires';

const boundsAt = (left: number, top: number, width: number, height: number): Bounds => ({ left, top, right: left + width, bottom: top + height, centerX: left + width / 2, centerY: top + height / 2 });

describe('a wire between two cards', () => {
  it('leaves and arrives level, its bend halfway across', () => {
    expect(horizontalCurve(0, 10, 100, 50)).toBe('M0 10 C50 10 50 50 100 50');
  });

  it('leaves and arrives upright between the actor and the scenario', () => {
    expect(verticalCurve(10, 0, 50, 100)).toBe('M10 0 C10 50 50 50 50 100');
  });
});

describe('what comes back from the outputs', () => {
  const core = boundsAt(300, 100, 200, 100);
  const high = { name: 'high', from: boundsAt(600, 0, 100, 50) };
  const low = { name: 'low', from: boundsAt(600, 200, 100, 50) };
  const lanes = returnLanes([high, low], { lowest: 250, rightmost: 700, core });

  it('takes the innermost lane from the lowest output, so that no wire crosses another', () => {
    expect(lanes.map(({ returned }) => returned.name)).toEqual(['low', 'high']);
    expect(lanes[0]!.top).toBeGreaterThan(250);
    expect(lanes[1]!.top).toBeGreaterThan(lanes[0]!.top);
  });

  it('goes from the right side of its output to the left side of the scenario', () => {
    expect(lanes[0]!.path).toMatch(/^M700 225 /);
    expect(lanes[0]!.path).toMatch(/ L300 \d+$/);
  });
});

describe('the wires drawn on the page', () => {
  const PLACES: Readonly<Record<string, readonly [number, number, number, number]>> = {
    stage: [0, 0, 1000, 500],
    actor: [450, 0, 100, 50],
    core: [400, 200, 200, 100],
    input: [0, 200, 200, 100],
    produced: [800, 100, 200, 100],
    missing: [800, 300, 200, 100],
  };
  const OFFSETS = ['offsetLeft', 'offsetTop', 'offsetWidth', 'offsetHeight'] as const;
  const native = new Map([...OFFSETS, 'offsetParent' as const].map((name) => [name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)]));

  beforeEach(() => {
    OFFSETS.forEach((name, index) => Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get(this: HTMLElement) { return PLACES[this.dataset.place ?? this.id]?.[index] ?? 0; } }));
    Object.defineProperty(HTMLElement.prototype, 'offsetParent', { configurable: true, get(this: HTMLElement) { return this.id === 'stage' ? document.body : document.getElementById('stage'); } });
    document.body.innerHTML =
      '<div><div id="stage"><svg id="wires"></svg><div class="triggers" data-place="actor"></div><div class="http" id="http"></div>' +
      '<div class="side in"><div class="card" data-place="input"></div></div><div id="core"></div>' +
      '<div class="side out"><div class="card" data-place="produced" data-answer="0"></div><div class="card notProduced" data-place="missing"></div></div>' +
      '<div class="return" data-return="0"></div><div class="return" data-return="9"></div></div></div>';
  });

  afterEach(() => {
    for (const [name, descriptor] of native) if (descriptor !== undefined) Object.defineProperty(HTMLElement.prototype, name, descriptor);
    document.body.innerHTML = '';
  });

  const kinds = () => [...document.querySelectorAll('#wires path.wire')].map((path) => path.getAttribute('class')!.replace('wire wire-', ''));

  it('joins each input, each output, what came back and the actor, each in the way its card went', () => {
    drawBox();

    expect(kinds()).toEqual(['in', 'out', 'faded', 'faded', 'call', 'call']);
  });

  it('draws an event one way only, as nothing answers it', () => {
    document.getElementById('stage')!.classList.add('by-event');

    drawBox();

    expect(kinds().filter((kind) => kind === 'call')).toHaveLength(1);
  });

  it('rides the status on the wire back to the actor', () => {
    drawBox();

    expect(document.getElementById('http')!.style.top).toBe('125px');
  });
});
