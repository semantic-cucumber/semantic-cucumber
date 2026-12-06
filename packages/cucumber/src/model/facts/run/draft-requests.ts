import type { HttpRoute } from '../../../analysis/declarations/actions';
import { routeOfCall, type CalledRoute } from '../../judgements/project/coverage/http-coverage';
import type { Incompleteness } from '../../judgements/project/migration/incomplete-scenarios';

export interface UseCaseRoutes {
  readonly description: string;
  readonly routes: readonly HttpRoute[];
}

export interface DraftRequest {
  readonly method: string;
  readonly path: string;
  /** The use case whose route the request lands on, when one has it. */
  readonly useCase?: string;
}

/** The requests a scenario without use case sent, each once, with the use case of its route. */
export function draftRequests(calls: readonly CalledRoute[], useCases: readonly UseCaseRoutes[]): DraftRequest[] {
  const routes = useCases.flatMap(({ description, routes: own }) => own.map((route) => ({ ...route, useCase: description })));
  const seen = new Set<string>();
  return calls.flatMap((call) => {
    const identity = `${call.method.toUpperCase()} ${call.path}`;
    if (seen.has(identity)) return [];
    seen.add(identity);
    const route = routeOfCall(call, routes);
    return [{ method: call.method, path: call.path, ...(route === undefined ? {} : { useCase: route.useCase }) }];
  });
}

/** The incompleteness, its scenarios without use case given the requests their run sent. */
export function withDraftRequests(
  incompleteness: Incompleteness,
  runs: Readonly<Record<string, { readonly sutCalls?: readonly CalledRoute[] }>> | undefined,
  useCases: readonly UseCaseRoutes[],
): Incompleteness {
  return {
    ...incompleteness,
    scenarios: incompleteness.scenarios.map((scenario) => {
      const calls = runs?.[scenario.key]?.sutCalls ?? [];
      const withoutUseCase = scenario.problems.some((problem) => problem.kind === 'noUseCase');
      return withoutUseCase && calls.length > 0 ? { ...scenario, requests: draftRequests(calls, useCases) } : scenario;
    }),
  };
}
