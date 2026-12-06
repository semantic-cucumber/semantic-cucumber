import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../../src/i18n';
import { translatorOf } from '../../../../../../src/report/shell/start/page-context';
import { rightsScreenOf, type RightsModel } from '../../../../../../src/report/pages/run-report/back/rights/rights-view';
import { benchModelOf, frozenFactsNamed } from '../../../../invariants/bench-models';

// get-started, the tutorial's project, declares its use cases at the root of semantics/: outside any domain.
const { model } = benchModelOf('get-started', frozenFactsNamed('demo-shop-get-started.model.json'));
const screen = rightsScreenOf(model as unknown as RightsModel);

function domainNamesIn(locale: 'en' | 'fr'): { readonly grids: string[]; readonly details: string[] } {
  const say = translatorOf(createTranslator(CATALOGS[locale], locale) as never, locale);
  return {
    grids: screen.grids.flatMap((grid) => grid.domains.map((domain) => say(domain.label))),
    details: screen.details.flatMap((detail) => detail.domains.map((domain) => say(domain.label))),
  };
}

describe('the domain of the use cases declared outside a domain, in the rights', () => {
  it('bears one name in the grid and in the detail of an actor', () => {
    expect(screen.details.length).toBeGreaterThan(0);
    expect(domainNamesIn('en')).toEqual({ grids: ['Outside a domain'], details: screen.details.map(() => 'Outside a domain') });
    expect(domainNamesIn('fr')).toEqual({ grids: ['Hors domaine'], details: screen.details.map(() => 'Hors domaine') });
  });
});
