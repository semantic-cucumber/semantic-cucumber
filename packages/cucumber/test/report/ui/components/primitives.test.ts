import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { h, type VNode } from 'preact';
import { render } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { PageContextRoot, pageContextOf } from '../../../../src/report/shell/start/page-context';
import { Disclosure } from '../../../../src/report/ui/components/Disclosure';
import { Gauge } from '../../../../src/report/ui/components/Gauge';
import { shownAt } from '../../../../src/report/ui/text/shown';
import { StatusDot } from '../../../../src/report/ui/components/StatusDot';
import { Text } from '../../../../src/report/ui/components/Text';

const context = pageContextOf('en', createTranslator(CATALOGS.en, 'en') as never);
function rendered<Props>(node: VNode<Props>): string {
  return render(h(PageContextRoot.Provider, { value: context }, node));
}

describe('the attribute that names the field shown', () => {
  it('names one field, or several on one element', () => {
    expect(shownAt('header.title')).toEqual({ 'data-shown': 'header.title' });
    expect(shownAt('tip.branch', 'tip.value')).toEqual({
      'data-shown': 'tip.branch tip.value',
    });
  });
});

describe('Text', () => {
  it('says a text of the view in a span', () => {
    expect(rendered(h(Text, { said: { key: 'common.scenarios', params: { count: 2 } } }))).toBe('<span>2 scenarios</span>');
  });

  it('names the field it shows, on its own element, in the tag and class asked', () => {
    expect(
      rendered(
        h(Text, {
          said: 'Orders',
          path: 'header.title',
          tag: 'b',
          class: 'name',
        }),
      ),
    ).toBe('<b class="name" data-shown="header.title">Orders</b>');
  });

  it('escapes what it says, unless the wording of the catalog carries its own markup', () => {
    const escaped = rendered(h(Text, { said: '<i>x</i>' }));
    expect(escaped).not.toContain('<i>');
    expect(escaped).toContain('&lt;i');
    expect(
      rendered(
        h(Text, {
          said: { key: 'apis.contextOne', params: { name: 'Orders' } },
          markup: true,
        }),
      ),
    ).toBe('<span>Context: <b>Orders</b></span>');
  });

  it('refuses to render outside the root of the report, which gives it its context', () => {
    expect(() => render(h(Text, { said: 'Orders' }))).toThrow('A component of the report is rendered outside its root.');
  });
});

describe('Gauge', () => {
  it('draws a measure as a bar filled to its percent, coloured by its tier', () => {
    expect(rendered(h(Gauge, { percent: 40, tier: 'mid' }))).toBe('<span class="meter"><span class="meter-fill t-mid" style="width:40%"></span></span>');
  });
});

describe('StatusDot', () => {
  it('draws a status as a dot: passed, failed, or anything else', () => {
    expect(rendered(h(StatusDot, { status: 'passed' }))).toBe('<span class="scn-dot st-pass"></span>');
    expect(rendered(h(StatusDot, { status: 'failed' }))).toBe('<span class="scn-dot st-fail"></span>');
    expect(rendered(h(StatusDot, { status: 'other' }))).toBe('<span class="scn-dot st-other"></span>');
  });
});

describe('Disclosure', () => {
  it('folds its content under a summary that names the field it shows', () => {
    expect(
      rendered(
        h(Disclosure, {
          summary: 'More',
          path: 'details.title',
          class: 'fold',
          children: h('p', null, 'Inside'),
        }),
      ),
    ).toBe('<details class="fold"><summary data-shown="details.title">More</summary><p>Inside</p></details>');
  });

  it('leaves the summary unnamed when it shows no field', () => {
    expect(rendered(h(Disclosure, { summary: 'More', children: 'Inside' }))).toBe('<details><summary>More</summary>Inside</details>');
  });
});
