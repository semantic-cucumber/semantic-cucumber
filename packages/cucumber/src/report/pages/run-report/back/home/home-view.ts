import type { HomeDetailsView } from './details/home-details-view';
import { homeDetailsOf, type HomeDetailsFacts } from './details/home-details';
import type { HomeExplanationsView } from './explanations/home-explanations-view';
import { homeExplanationsOf, type HomeExplanationsFacts } from './explanations/home-explanations';
import { homeBlindOf, homeTracksOf, type HomeTracksFacts } from './guidance/home-guidance';
import type { HomeBlindView, HomeTracksView } from './guidance/home-guidance-view';
import type { HomeHeaderView } from './header/home-header-view';
import { homeDomainsOf, type HomeDomainsFacts } from './domains/home-domains';
import type { HomeDomainsView } from './domains/home-domains-view';
import { migrationViewOf, questionsViewOf, stackMatrixViewOf, uncoveredViewOf, type HomeUncoveredFacts, type LegacyQuestion } from './sections/home-sections';
import type { GapQuestion } from '../../../../../model/judgements/project/synthesis';
import type { MigrationView, QuestionView, StackMatrixView, UncoveredView } from './sections/home-sections-view';
import type { SourcesReading } from './guidance/missing-sources';
import { useCaseHolesOf } from '../../../../../model/judgements/project/migration/use-case-holes';
import type { ReportModel } from '../../../../../model/judgements/project/model';
import { homeHeaderOf, type HomeHeaderFacts } from './header/home-header';
import { waysScreenOf, type WaysScreen } from '../../shared/way/way-view';
import { scenariosPlayingNoUseCaseOf } from '../../../../../model/judgements/project/synthesis';
import { coverageShownOf } from '../../../../../model/judgements/project/run/coverage-shown';
import type { PlayedPart } from '../../../../../model/judgements/project/run/played-part';

export interface HomeView {
  readonly header: HomeHeaderView;
  readonly explanations: HomeExplanationsView;
  readonly details: HomeDetailsView;
  readonly blind: HomeBlindView | null;
  readonly tracks: HomeTracksView;
  readonly stackMatrix: StackMatrixView | null;
  readonly migration: MigrationView | null;
  /** Absent on a front that reads no inventory of routes: it serves none. */
  readonly uncovered: UncoveredView | null;
  readonly questions: readonly QuestionView[];
  readonly domains: HomeDomainsView;
  readonly ways: WaysScreen | null;
}

export type HomeFacts = { readonly playedPart?: PlayedPart } & HomeHeaderFacts & HomeExplanationsFacts & Omit<HomeDetailsFacts, 'scenariosPlayingNoUseCase'> & SourcesReading & HomeTracksFacts & HomeUncoveredFacts & HomeDomainsFacts & Pick<ReportModel, 'scenarios' | 'scenariosWithOneAct'> & { readonly ways?: ReportModel['ways'] } & { readonly synthesis: { readonly questions?: readonly (GapQuestion | LegacyQuestion)[] } };

/** Every figure of the home counts on the coverage shown: that of the use cases played after a run of a part chosen by hand. */
export function homeViewOf(model: HomeFacts): HomeView {
  const facts = { ...model, ...coverageShownOf(model) };
  return {
    header: homeHeaderOf(facts),
    explanations: homeExplanationsOf(facts),
    details: homeDetailsOf({ ...facts, scenariosPlayingNoUseCase: scenariosPlayingNoUseCaseOf(model) }),
    // What the project lacks is told of all it declares: a part that played no use case still declares them.
    blind: homeBlindOf(model),
    tracks: homeTracksOf(facts, useCaseHolesOf(facts.scenariosWithOneAct, facts.execution)),
    stackMatrix: stackMatrixViewOf(facts.execution),
    migration: migrationViewOf(facts.execution),
    uncovered: uncoveredViewOf(facts),
    questions: questionsViewOf(facts.synthesis.questions ?? []),
    domains: homeDomainsOf(facts),
    ways: waysScreenOf({ ways: facts.ways ?? [], executed: Boolean(facts.execution), summary: facts.execution?.summary, scenarios: facts.scenarios }),
  };
}
