import type { OpDependency, StepDeclaration } from '../../analysis/declarations/step-declarations';
import type { FactCheckDeclaration } from '../../analysis/phrases/observed-reads';
import type { HeldTarget } from '../facts/run/held-systems';

export type ObservedReference = string | HeldTarget;

export type ResolvedCheck = Omit<FactCheckDeclaration, 'observes'> & { readonly observes: ObservedReference };

export type ResolvedDependency = Omit<OpDependency, 'op'> & { readonly op: ObservedReference };

export type ResolvedDeclaration = Omit<StepDeclaration, 'checks' | 'facets' | 'deps'> & {
  readonly checks?: readonly ResolvedCheck[];
  readonly facets?: readonly ObservedReference[];
  readonly deps?: readonly ResolvedDependency[];
};
