import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { badgeOf } from '../../../../src/entry-points/lsp/runs/case-badges';

const english = createTranslator(CATALOGS.en, 'en');
const french = createTranslator(CATALOGS.fr, 'fr');
const NOMINAL = { key: 'a.feature:3|A', feature: 'features/a.feature', line: 3, cases: ['nominal'], outcomes: ['200'], scope: { relation: 'inScope' as const, reading: 'nominal' as const } };
const FORBIDDEN = { ...NOMINAL, cases: ['forbidden'], outcomes: ['403'], scope: { relation: 'outOfScope' as const, reading: 'forbiddenCovered' as const } };

describe('the case a scenario tests, at the end of its line', () => {
  it('says nothing of a scenario an event triggers whose Thens class it in no case', () => {
    expect(badgeOf({ key: 'a.feature:3|A', feature: 'features/a.feature', line: 3, cases: [] }, english, 'passed')).toBeUndefined();
  });

  it('keeps the case and turns to a failure when the last run of the scenario failed', () => {
    expect(badgeOf(NOMINAL, english, 'failed')).toMatchObject({ label: 'nominal · in scope · scenario failed', intention: 'failed' });
    expect(badgeOf(NOMINAL, english, 'failed')?.tooltip).toMatch(/ The last run of this scenario failed\.$/);
  });

  it('says the failure of an error case after its code', () => {
    expect(badgeOf(FORBIDDEN, english, 'undefined')).toMatchObject({ label: '⊘ forbidden · 403 · out of scope · scenario failed', intention: 'failed' });
  });

  it('says it in the language of the editor', () => {
    expect(badgeOf(NOMINAL, french, 'failed')?.label).toBe('nominal · dans le périmètre · scénario en échec');
  });

  it('tells, after the code received, that a call targeting no resource leaves no scope to judge', () => {
    const { scope: _scope, ...withoutTarget } = NOMINAL;
    expect(badgeOf(withoutTarget, english, 'passed')?.tooltip).toBe('Answered 200. The call targets no resource: there is no scope to judge.');
  });

  it('tells, after the code received, where the resource stands to the actor\'s scope', () => {
    expect(badgeOf(NOMINAL, english, 'passed')?.tooltip).toBe("Answered 200. The call targets resources within the actor's scope.");
    expect(badgeOf(FORBIDDEN, english, 'passed')?.tooltip).toBe("Answered 403. The call targets a resource out of the actor's scope.");
    const isolated = { ...FORBIDDEN, outcomes: ['204'], scope: { relation: 'outOfScope' as const, reading: 'isolated' as const } };
    expect(badgeOf(isolated, french, 'passed')?.tooltip).toBe("A répondu 204. L'appel vise une ressource hors du périmètre de l'acteur, mais rien n'a changé ou la réponse était vide : les données sont restées isolées.");
  });

  it('tells why a success could not be judged, and what a possible leak does not prove', () => {
    const unjudged = { ...NOMINAL, scope: { relation: 'unjudged' as const, reading: 'unjudgedSuccess' as const } };
    expect(badgeOf(unjudged, french, 'passed')?.tooltip).toBe("A répondu 200. L'acteur ou une ressource visée n'a pas de périmètre déclaré : la bibliothèque ne peut donc pas juger si l'acteur avait le droit d'y accéder.");
    const leak = { ...FORBIDDEN, outcomes: ['200'], scope: { relation: 'outOfScope' as const, reading: 'possibleLeak' as const } };
    expect(badgeOf(leak, french, 'passed')?.tooltip).toBe("A répondu 200. L'appel vise une ressource hors du périmètre de l'acteur. Le service a changé quelque chose, ou sa réponse n'était pas vide : ce scénario ne prouve donc pas que l'accès est refusé, et il ne compte pour aucun cas du use case.");
  });

  it('is the case alone when the scenario passed', () => {
    expect(badgeOf(NOMINAL, english, 'passed')).toMatchObject({ label: '✓ nominal · in scope', intention: 'passed' });
  });
});
