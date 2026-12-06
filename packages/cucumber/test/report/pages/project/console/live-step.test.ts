// @vitest-environment happy-dom
import { h, options, render } from 'preact';
import { describe, expect, it } from 'vitest';
import { LiveStep } from '../../../../../src/report/pages/project/console/LiveStep';

// Drawn in the gesture itself, as the page takes its screens over.
options.debounceRendering = (rendering) => rendering();

describe('a scenario listed in the console of a run', () => {
  it('unfolds its steps on a click, its head marked open, and folds them on another', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const line = {
      glyph: '✓',
      tone: 'st-passed' as const,
      name: 'An order is placed',
      steps: [{ glyph: '✓', tone: 'st-passed' as const, text: 'Given a cart' }],
      noStep: null,
      copied: '',
    };
    render(h(LiveStep, { line, path: 'live.lines.0' }), container);
    const head = container.querySelector<HTMLElement>('.scn-h')!;
    const body = container.querySelector<HTMLElement>('.scn-b')!;

    expect([head.className, body.hidden]).toEqual(['scn-h', true]);
    head.click();
    expect([head.className, body.hidden, body.textContent]).toEqual(['scn-h open', false, '✓ Given a cart']);
    head.click();
    expect([head.className, body.hidden]).toEqual(['scn-h', true]);
  });

  it('is unfolded at the keyboard: its head is a button saying whether it is open', () => {
    const container = document.createElement('div');
    const line = { glyph: '✓', tone: 'st-passed' as const, name: 'An order is placed', steps: [], noStep: null, copied: '' };
    render(h(LiveStep, { line, path: 'live.lines.0' }), container);
    const head = container.querySelector<HTMLButtonElement>('.scn-h')!;

    head.click();

    expect([head.tagName, head.type, head.getAttribute('aria-expanded')]).toEqual(['BUTTON', 'button', 'true']);
  });
});
