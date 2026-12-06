import { type Execution } from '../../../../../../model/facts/run/execution';
import { lastRunTallyOf } from '../../../../../../model/judgements/project/run/stack-matrix';
import type { Incompleteness } from '../../../../../../model/judgements/project/migration/incomplete-scenarios';
import type { CorpusHealth } from '../../../../../../model/judgements/project/model';
import type { Quality } from '../../../../../../model/judgements/project/migration/quality';
import type { NominalConcentration } from '../../../../../../model/judgements/project/synthesis';
import type { DetailFigure, HomeDetailsView, NominalFigure } from './home-details-view';
import { catalogText } from '../../../../../../support/view-text';

export interface HomeDetailsFacts {
  readonly corpus: CorpusHealth;
  readonly synthesis: { readonly nominal?: NominalConcentration };
  readonly incompleteness?: Incompleteness | null;
  readonly execution: Execution | null;
  readonly quality?: Quality | null;
  /** Counted across the whole suite, whatever the run played. */
  readonly scenariosPlayingNoUseCase: number;
  readonly ofThePlayedPart?: boolean;
}

export function homeDetailsOf({ corpus, synthesis, incompleteness, execution, quality, scenariosPlayingNoUseCase, ofThePlayedPart }: HomeDetailsFacts): HomeDetailsView {
  const measured = incompleteness !== undefined && incompleteness !== null;
  const useCases = corpus.useCases ?? corpus.actions;
  // Beside a coverage counted on the use cases played, the volume says it is that of the suite.
  const ofTheSuite = ofThePlayedPart === true ? 'InTheSuite' : '';
  return {
    scenarios: { value: String(corpus.scenarios), label: catalogText(`home.more.scenarios${ofTheSuite}`, { count: corpus.scenarios }) },
    useCases: { value: String(useCases), label: catalogText(`home.more.actions${ofTheSuite}`, { count: useCases }) },
    features: { value: String(corpus.features), label: catalogText(`home.more.features${ofTheSuite}`, { count: corpus.features }) },
    passed: execution === null || measured ? null : passedOf(execution),
    executions: execution === null || !execution.summary.variants ? null : { value: String(execution.summary.total), label: catalogText('home.more.runs', { variants: execution.summary.variants }) },
    nominal: synthesis.nominal === undefined ? null : nominalOf(synthesis.nominal, scenariosPlayingNoUseCase),
    quality: measured && quality !== undefined && quality !== null ? { percent: quality.percent } : null,
  };
}

function passedOf(execution: Execution): DetailFigure {
  const tally = lastRunTallyOf(execution.summary, execution.matrix);
  return { value: `${tally.passed}/${tally.total}`, label: catalogText('home.more.passed') };
}

function nominalOf(nominal: NominalConcentration, unattached: number): NominalFigure | null {
  if (nominal.totalScenarios === 0) return null;
  return {
    nominalScenarios: nominal.nominalScenarios,
    totalScenarios: nominal.totalScenarios,
    label: catalogText('home.more.nominal', { count: nominal.nominalScenarios, percent: nominal.percent }),
    hint: [catalogText('home.more.nominalTotal', { total: nominal.totalScenarios }), ...(unattached > 0 ? [catalogText('home.more.nominalUnattached', { count: unattached })] : [])],
  };
}
