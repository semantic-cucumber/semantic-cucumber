import { describe, expect, it } from 'vitest';
import { scopedPagesOf } from '../../../../src/model/judgements/project/front-facts';
import type { PageDeclaration } from '../../../../src/analysis/declarations/pages';
import type { ScenarioRun } from '../../../../src/model/facts/run/execution';

const cart = { kind: 'page', variable: 'CartPage', route: '/cart', regions: [], targets: [] } as unknown as PageDeclaration;
const chrome = { kind: 'layout', variable: 'Layout', regions: [], targets: [] } as unknown as PageDeclaration;
const played = (pageScopes?: ScenarioRun['pageScopes']) => ({ feature: 'features/cart/view.feature', line: 3, scenario: 'S', status: 'passed', ...(pageScopes ? { pageScopes } : {}) }) as unknown as ScenarioRun;

describe('the pages the coverage counts on', () => {
  it('are shown where the run recorded each one, the layout under its route', () => {
    const pages = scopedPagesOf([cart, chrome], [played(), played([{ route: '/cart', roots: ['main'] }, { route: '*', roots: ['header'] }])]);

    expect(pages.map(({ kind, scope }) => ({ kind, scope }))).toEqual([
      { kind: 'page', scope: { roots: ['main'] } },
      { kind: 'layout', scope: { roots: ['header'] } },
    ]);
  });

  it('keep a page the run did not list shown nowhere', () => {
    expect(scopedPagesOf([cart], [played([{ route: '/login', wholeScreen: true }])])[0]?.scope).toBeUndefined();
  });
});
