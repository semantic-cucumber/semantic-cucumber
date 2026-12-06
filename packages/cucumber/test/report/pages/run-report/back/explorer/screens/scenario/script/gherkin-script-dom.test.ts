// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../../../../../../src/i18n';
import { h, render } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ScriptLineShown, ScriptScreen } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/script/script-view';
import { PageContextRoot, pageContextOf } from '../../../../../../../../../src/report/shell/start/page-context';
import { NO_NAVIGATION } from '../../../../../../../../../src/report/shell/navigation/page-link';
import { GherkinScript } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/script/GherkinScript';

const translate = createTranslator(CATALOGS.en, 'en');

const line = (over: Partial<ScriptLineShown> = {}): ScriptLineShown => ({
  mark: null,
  keyword: 'Given',
  role: 'context',
  parts: [{ text: 'an order', actor: false }],
  warnings: null,
  state: null,
  systems: [],
  core: null,
  error: null,
  ...over,
});

function drawn(script: Partial<ScriptScreen>, commands: Record<string, (...args: unknown[]) => unknown> = {}): HTMLElement {
  document.body.innerHTML = '<section id="ucScript"></section>';
  const root = document.getElementById('ucScript')!;
  const context = pageContextOf('en', translate as never, {}, undefined, { navigation: NO_NAVIGATION, commands });
  render(h(PageContextRoot.Provider, { value: context }, h(GherkinScript, { script: { title: null, heading: null, lines: [], empty: null, ...script } })), root);
  return root;
}

const html = (element: Element | null | undefined) => (element?.outerHTML ?? '').replace(/ data-shown(?:-title)?="[^"]*"/g, '');

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the Gherkin script of a scenario', () => {
  it('says there is no step when the scenario has none', () => {
    const root = drawn({ empty: { key: 'gherkin.noStep' } });

    expect(root.querySelector('.gk-lines')?.innerHTML.replace(/ data-shown="[^"]*"/g, '')).toBe(`<div class="uc-empty">${translate('gherkin.noStep')}</div>`);
  });

  it('writes each step with its keyword coloured by its role, its actor boxed, and its mark', () => {
    const root = drawn({
      lines: [
        line({
          keyword: 'When',
          role: 'action',
          parts: [
            { text: 'alice', actor: true },
            { text: ' places an order', actor: false },
          ],
          mark: { glyph: '✓', tone: 'pass', title: 'passed' },
        }),
      ],
    });

    const shown = root.querySelector('.gk-line')!;
    expect(shown.querySelector('.gk-kw')?.className).toBe('gk-kw gk-act');
    expect(shown.querySelector('.gk-actor')?.textContent).toBe('alice');
    expect(shown.querySelector('.gk-txt')?.textContent).toBe('alice places an order');
    expect(html(shown.querySelector('.gk-st'))).toBe('<span class="gk-st gk-st-pass" title="passed">✓</span>');
  });

  it('points a step at the systems it touches, a payload clickable, an absence struck through', () => {
    const showPayload = vi.fn();
    const root = drawn(
      {
        lines: [
          line({
            systems: [
              { key: 'db:orders', title: 'orders', sub: 'created', absent: false, payloads: [{ system: 'db:orders' }] },
              { key: 'mail:outbox', title: 'outbox', sub: null, absent: true, payloads: [] },
            ],
          }),
        ],
      },
      { showPayload },
    );

    const systems = root.querySelector('.gk-syss')!;
    expect(systems.textContent).toBe('→ orders · createdoutbox');
    expect(Array.from(systems.querySelectorAll('.gk-sys')).map((system) => system.className)).toEqual(['gk-sys gk-sys-cl', 'gk-sys gk-sys-absent']);
    expect(root.querySelector('.gk-line')?.getAttribute('data-systems')).toBe(encodeURIComponent(JSON.stringify(['db:orders', 'mail:outbox'])));
    systems.querySelector<HTMLElement>('.gk-sys-cl')!.click();
    expect(showPayload).toHaveBeenCalledWith([{ system: 'db:orders' }]);
  });

  it('points the action step at the use case itself', () => {
    const root = drawn({ lines: [line({ core: { key: 'gherkin.towardCore' } })] });

    expect(root.querySelector('.gk-line')?.hasAttribute('data-core')).toBe(true);
    expect(root.querySelector('.gk-syss')?.textContent).toBe(`→ ${translate('gherkin.towardCore')}`);
  });

  it('marks a failed step and shows its error under it', () => {
    const root = drawn({ lines: [line({ state: 'failed', error: 'expected 201' })] });

    expect(root.querySelector('.gk-line')?.className).toBe('gk-line gk-failed');
    expect(root.querySelector('.gk-line + pre.gk-err')?.textContent).toBe('expected 201');
  });

  it('opens the warnings of a weak step on a click of its line, not on a click of its payload', () => {
    const showWarnings = vi.fn();
    const showPayload = vi.fn();
    const warnings = { items: [{ kind: 'sem' as const, message: { key: 'gherkin.towardCore' as const } }], example: null };
    const root = drawn(
      { lines: [line({ warnings, systems: [{ key: 'db:orders', title: 'orders', sub: null, absent: false, payloads: [{}] }] })] },
      { showWarnings, showPayload },
    );

    const weak = root.querySelector<HTMLElement>('.gk-line.gk-hasw')!;
    expect(weak.querySelector('.gk-txt .gk-warn')?.textContent).toBe('⚠');
    expect(weak.getAttribute('data-w')).toBe(encodeURIComponent(JSON.stringify([{ k: 'sem', m: translate('gherkin.towardCore') }])));
    weak.querySelector<HTMLElement>('.gk-sys-cl')!.click();
    expect(showWarnings).not.toHaveBeenCalled();
    weak.click();
    expect(showWarnings).toHaveBeenCalledWith(warnings);
  });
});
