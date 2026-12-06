import { type EffectRegistry } from '../../fact-checks/effects';
import type { ScenarioObservation } from '../../observation/observation';
import type { UseCaseTagDependencies } from '../../use-cases/use-case-tag-gate';
import { type LegacyDependencies } from '../legacy';
import { type WayDependencies } from '../ways';
import { PhraseStep } from '../phrase-step';

export type Define = (...args: never[]) => void;

/** What a check needs to tie a phrase to its system. */
export interface EffectDependencies {
  readonly effects: EffectRegistry;
  readonly observation: () => ScenarioObservation;
}

/** Where a semantic step goes once registered: the compilation that turns its phrase into Cucumber's regex. */
export interface PhraseDependencies {
  readonly track: (step: PhraseStep) => void;
}

export interface OperationDependencies {
  readonly effects?: EffectDependencies;
  readonly ways?: WayDependencies;
  readonly phrases?: PhraseDependencies;
  readonly legacy?: LegacyDependencies;
  readonly useCaseTag?: UseCaseTagDependencies;
}
