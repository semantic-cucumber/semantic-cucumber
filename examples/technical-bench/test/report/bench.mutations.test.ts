import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { reportMutations } from '../../../../tools/report-mutations/report-suite';
import { holesOf, runOf } from '../../../../tools/report-mutations/expectations';
import { reportScreensOf } from '../../../../tools/report-views/screens';

const bench = reportMutations('examples/technical-bench');

// bus/across-topics.feature: its last Then reads the slice derived from the two topics read together.
const readingNeverChecked = bench.mutate('A reading is found on the bus without naming its topic').without.Then.Fact('the bus carries a message about the sensor "cellar"');

beforeAll(() => bench.play(), 10 * 60_000);
afterAll(() => bench.cleanUp());

describe('a slice derived from the topics of a bus read together', () => {
  // bus/avro.feature: its Thens read the topic of the readings, the only one the act publishes on.
  it('is not denounced when a phrase read the topic that carried the message', () => {
    for (const subject of bench.scenario('An Avro message reaches the decode byte for byte, with its key and headers').inRuns()) expect(holesOf(subject)).toEqual([]);
  });

  it('credits the topics when a phrase read it', () => {
    for (const subject of bench.scenario('A reading is found on the bus without naming its topic').inRuns()) expect(holesOf(subject)).toEqual([]);
  });

  it('leaves one unverified effect, on the topic that carried the message, when no phrase read it', () => {
    expect(readingNeverChecked).toShowHole('bus:readings');
    for (const { mutant } of readingNeverChecked.inRuns()) expect(holesOf(mutant)).toHaveLength(1);
  });
});

describe('a feature written in French', () => {
  // http/written-in-french.feature: Soit, Quand, Alors, Et, Et.
  it('gives each step the role its keyword tells, as an English feature does', () => {
    for (const subject of bench.scenario("La clé d'API de l'acteur et la query de l'appel arrivent au service").inRuns()) {
      expect(runOf(subject).entry.gherkin.map((step) => step.role)).toEqual(['context', 'action', 'outcome', 'outcome', 'outcome']);
    }
  });
});

// steps/http.steps.ts: the APIs hand their token through one helper, which receives the operation it mocks. The use
// case plays in features/http/shared-route.feature alone, whose steps hand the tokens of the catalog and the payments.
describe('a use case whose tokens are mocked through a helper that receives the operation', () => {
  it('depends on each API the steps hand to the helper, and on no system named after its parameter', () => {
    const sheets = (reportScreensOf(bench.report, new Date(0))['use-cases'] as { readonly sheets: Record<string, { readonly dependencies?: { readonly entries: readonly { readonly system: string }[] } }> }).sheets;
    const systems = (Object.entries(sheets).find(([name]) => name.startsWith('Ask each external API for its token'))?.[1].dependencies?.entries ?? []).map((entry) => entry.system);

    expect([...systems].sort()).toEqual(['catalog:tokens', 'payments:tokens']);
  });
});
