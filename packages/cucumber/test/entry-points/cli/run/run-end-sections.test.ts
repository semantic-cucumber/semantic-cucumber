import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { runEndSections, type RunEndReading } from '../../../../src/entry-points/cli/run/run-end-sections';
import { benchModelOf, frozenFactsNamed } from '../../../report/invariants/bench-models';

const en = createTranslator(CATALOGS.en, 'en');
const fr = createTranslator(CATALOGS.fr, 'fr');
const catalog = benchModelOf('demo-shop-catalog', frozenFactsNamed('demo-shop-catalog.model.json'));

function readingOf(overrides: Partial<RunEndReading> = {}): RunEndReading {
  return {
    model: catalog.model,
    runs: catalog.runs,
    analysis: { ...catalog.facts.analysis, parameterTypeCoincidences: [], unreadValues: [] },
    pointer: { kind: 'check' },
    modelPath: 'reports/demo-shop-catalog.model.json',
    modelShown: 'written',
    pagePath: 'reports/semantic-report.html',
    tracePath: 'reports/semantic-exec.json',
    ...overrides,
  };
}

describe('the end of a run, before its verdict', () => {
  it('ends with the report section, which names the model the run wrote', () => {
    expect(runEndSections(readingOf(), en).at(-1)).toBe('\nReport\n  Model: reports/demo-shop-catalog.model.json');
    expect(runEndSections(readingOf(), fr).at(-1)).toBe('\nRapport\n  Modèle : reports/demo-shop-catalog.model.json');
  });

  it('says a partial run left the model of the whole suite as it was, and that the page and the trace on disk are its own', () => {
    expect(runEndSections(readingOf({ modelShown: 'keptOfAPart' }), en).at(-1)).toBe(
      '\nReport\n  Partial run: the model reports/demo-shop-catalog.model.json is left as it was.\n  The page reports/semantic-report.html and the trace reports/semantic-exec.json are those of this partial run.',
    );
    expect(runEndSections(readingOf({ modelShown: 'keptOfAPart' }), fr).at(-1)).toBe(
      '\nRapport\n  Run partiel : le modèle reports/demo-shop-catalog.model.json est laissé tel quel.\n  La page reports/semantic-report.html et la trace reports/semantic-exec.json sont celles de ce run partiel.',
    );
  });

  it('says an interrupted run joined no history, then that the model of the suite was left as it was, when there is one', () => {
    const interrupted = { started: 2, total: 3 };

    expect(runEndSections(readingOf({ interrupted, modelShown: 'keptAsItWas' }), en).at(-1)).toBe(
      "\nReport\n  Interrupted run, 2 of 3 scenarios started. No point is added to the project's history.\n  The model reports/demo-shop-catalog.model.json is left as it was.",
    );
    expect(runEndSections(readingOf({ interrupted, modelShown: 'none' }), en).at(-1)).toBe("\nReport\n  Interrupted run, 2 of 3 scenarios started. No point is added to the project's history.");
    expect(runEndSections(readingOf({ interrupted, modelShown: 'keptOfAPart' }), en).at(-1)).toBe(
      "\nReport\n  Interrupted run, 2 of 3 scenarios started. No point is added to the project's history.\n  Partial run: the model reports/demo-shop-catalog.model.json is left as it was.\n  The page reports/semantic-report.html and the trace reports/semantic-exec.json are those of this partial run.",
    );
  });

  it('points to check for the details of what the run left unverified, unless check cannot read this run', () => {
    const [pointed] = runEndSections(readingOf(), en);
    const [unpointed] = runEndSections(readingOf({ pointer: { kind: 'none' } }), en);

    expect(pointed).toContain('→ semantic-cucumber check details these findings, with the system, the stub or the operation concerned.');
    expect(unpointed).not.toContain('semantic-cucumber check');
  });
});
