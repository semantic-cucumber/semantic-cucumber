// @vitest-environment happy-dom
import { h, render } from 'preact';
import { afterEach, describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../../src/i18n';
import { PageContextRoot, pageContextOf } from '../../../../../../src/report/shell/start/page-context';
import { FrontScenarioEffects } from '../../../../../../src/report/pages/run-report/front/scenarios/FrontScenarioEffects';
import { frontScenarioEffectsOf } from '../../../../../../src/report/pages/run-report/front/scenarios/front-scenario-effects';

const translate = createTranslator(CATALOGS.en, 'en');
const cart = { system: 'storage:shop.cart', change: { kind: 'entries', count: 1 }, samples: ['{"sku":"desk-lamp"}'] };
const viewed = { system: 'storage:tab.recentlyViewed', change: { kind: 'entries', count: 1 }, samples: ['{"sku":"desk-lamp"}'] };

function drawn(opened: unknown[] = [], status = 'passed'): HTMLElement {
  document.body.innerHTML = '<div id="head"></div>';
  const body = document.getElementById('head')!;
  const effects = frontScenarioEffectsOf({ status, silentEffects: [cart], otherReactions: [viewed] })!;
  render(h(PageContextRoot.Provider, { value: pageContextOf('en', translate as never) }, h(FrontScenarioEffects, { effects, onPayloads: (payloads) => void opened.push(payloads) })), body);
  return body;
}

const clean = (value: string | null | undefined) => (value ?? '').replace(/\s+/g, ' ').trim();

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the effects of a front scenario nobody checked, drawn', () => {
  it('shows the holes, each with what changed', () => {
    const body = drawn();

    expect(clean(body.querySelector('.fs-unchecked .fs-effects-l')?.textContent)).toBe('Effects nobody checked');
    expect(Array.from(body.querySelectorAll('.fs-unchecked li')).map((line) => clean(line.textContent))).toEqual(['storage:shop.cart 1 entry']);
  });

  it('shows what a scenario that did not pass left as observed, without calling it a hole', () => {
    const body = drawn([], 'failed');

    expect(body.querySelector('.fs-unchecked')).toBeNull();
    expect(clean(body.querySelector('.fs-observed .fs-effects-l')?.textContent)).toBe('Effects observed');
    expect(Array.from(body.querySelectorAll('.fs-observed li')).map((line) => clean(line.textContent))).toEqual(['storage:shop.cart 1 entry']);
  });

  it('folds the other effects under their count, closed until the reader opens them', () => {
    const body = drawn();
    const folded = body.querySelector('details.fs-others') as HTMLDetailsElement;

    expect(folded.open).toBe(false);
    expect(clean(folded.querySelector('summary')?.textContent)).toBe('1 other effect, owned by no gesture in particular');
    expect(Array.from(folded.querySelectorAll('li')).map((line) => clean(line.textContent))).toEqual(['storage:tab.recentlyViewed 1 entry']);
  });

  it('opens what an effect holds when the reader clicks it', () => {
    const opened: unknown[] = [];
    const body = drawn(opened);

    (body.querySelector('.fs-unchecked li a') as HTMLElement).click();

    expect(opened).toEqual([[cart]]);
  });
});
