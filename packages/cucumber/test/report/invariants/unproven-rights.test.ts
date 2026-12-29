import { describe, expect, it } from 'vitest';
import type { Branch } from '../../../src/model/branches';
import type { ScenarioRun } from '../../../src/model/facts/run/execution';
import type { ActionEntry, Right } from '../../../src/model/judgements/project/model';
import { contextKeyOf } from '../../../src/model/judgements/project/use-cases/contexts';
import type { ScenarioModel } from '../../../src/model/scenario-model';
import { playedBenchModels, withScenarioStatus, type BenchModel } from './bench-models';

// The nets play green runs only: what a red or unplayed scenario proves is tried here on the real benches, against the
// rule written out below rather than against what the green run showed.
const SAMPLED_PER_BENCH = 6;

type Expected = Pick<Right, 'grant' | 'reason'>;

interface Sampled {
  readonly key: string;
  readonly feature: string;
  readonly line: number;
}

const success = (code: string) => code.startsWith('2');

const ranIn = (bench: BenchModel, key: string): boolean => bench.runs.some((run) => run.feature.endsWith(`/${key.split(':')[0]}`) && key.endsWith(`:${run.line}|${run.scenario}`));

// A scenario a tag leaves out of the run is written on its branch yet proves nothing: only those that ran are counted.
function playedBy(bench: BenchModel, action: ActionEntry, actor: string): readonly string[] {
  const written = action.branches.filter((branch) => branch.actor === actor).flatMap((branch) => branch.played.map((scenario) => scenario.key));
  return [...new Set(written)].filter((key) => ranIn(bench, key));
}

/** A caller declared as someone, every act of whose scenarios presented nothing, proves no right on a reserved entry. */
function presentedNothing(bench: BenchModel, actor: string, keys: readonly string[]): boolean {
  if (bench.facts.analysis.actorKinds?.[actor] === 'anonymous') return false;
  const runs = bench.runs.filter((run) => keys.some((key) => key.endsWith(`:${run.line}|${run.scenario}`)));
  const acts = runs.flatMap((run) => (run.acts ?? []).filter((act) => act.actor === actor));
  return acts.length > 0 && acts.every((act) => !act.authenticated);
}

/** The verdict codes written by these branches call for, as the rights page of the site states it. */
function backVerdictOf(branches: readonly Branch[]): Expected {
  const codes = new Set(branches.flatMap((branch) => branch.outcomes));
  const succeeding = branches.filter((branch) => branch.outcomes.some(success));
  if (succeeding.length > 0) return { grant: succeeding.every((branch) => branch.scopeRelation === 'outOfScope') ? 'unmeasured' : 'allowed', reason: null };
  if (codes.has('401')) return { grant: 'refused', reason: 'auth' };
  const hidden = branches.some((branch) => branch.scopeRelation === 'outOfScope' && branch.outcomes.includes('404'));
  if (codes.has('403') || hidden) {
    const refusing = branches.filter((branch) => branch.outcomes.includes('403'));
    const role = refusing.length > 0 && refusing.every((branch) => branch.rolesExplicit && !branch.scopeExplicit);
    return { grant: 'refused', reason: role ? 'role' : hidden || refusing.some((branch) => branch.scopeExplicit) ? 'scope' : null };
  }
  return { grant: codes.size > 0 ? 'inconclusive' : 'unknown', reason: null };
}

/** What a scenario of the screen wrote: a refusal it expects, an outage it poses, a business refusal it declares, else the nominal case. */
function screenVerdictOf(models: readonly ScenarioModel[], runs: readonly ScenarioRun[], branches: readonly Branch[]): Expected {
  const refusing = models.filter((model) => (model.gherkin ?? []).some((step) => step.expectsRefusal === true));
  const nominal = (model: ScenarioModel): boolean =>
    !refusing.includes(model) && !model.dependencies.some((dependency) => dependency.failing) && !(model.gherkin ?? []).some((step) => step.businessRefusal === true);
  if (models.some(nominal)) return { grant: 'allowed', reason: null };
  const measured = runs.map((run) => run.refusal?.kind).find((kind) => kind !== undefined);
  if (measured === 'unauthenticated') return { grant: 'refused', reason: 'auth' };
  if (refusing.length > 0) return { grant: 'refused', reason: branches.every((branch) => branch.rolesExplicit) ? 'role' : null };
  return { grant: 'inconclusive', reason: null };
}

function expectedOf(bench: BenchModel, action: ActionEntry, actor: string, keys: readonly string[]): Expected {
  const branches = action.branches.filter((branch) => branch.actor === actor).map((branch) => ({ ...branch, played: branch.played.filter((scenario) => keys.includes(scenario.key)) }));
  const kept = branches.filter((branch) => branch.played.length > 0);
  const reserved = action.access === 'authenticated' || action.access === 'restricted' || action.accessSignal !== undefined;
  if (action.uiCases === undefined) {
    const models = bench.facts.analysis.models.filter((model) => keys.includes(model.key));
    const written = kept.map((branch) => ({ ...branch, outcomes: [...new Set(models.filter((model) => branch.played.some((scenario) => scenario.key === model.key)).flatMap((model) => model.outcomes))] }));
    const verdict = backVerdictOf(written);
    return success(String(written.flatMap((branch) => branch.outcomes).find(success) ?? '')) && reserved && presentedNothing(bench, actor, keys) ? { grant: 'unknown', reason: null } : verdict;
  }
  const models = bench.facts.analysis.models.filter((model) => keys.includes(model.key));
  const runs = bench.runs.filter((run) => models.some((model) => model.line === run.line && run.feature.endsWith(model.feature)));
  const verdict = screenVerdictOf(models, runs, kept);
  return verdict.grant === 'allowed' && reserved && presentedNothing(bench, actor, keys) ? { grant: 'unknown', reason: null } : verdict;
}

function samplesOf(bench: BenchModel, keep: (played: readonly string[]) => boolean): Sampled[] {
  const placeOf = new Map(bench.facts.analysis.models.map((model) => [model.key, { feature: model.feature, line: model.line }]));
  const keys = new Set(bench.model.actions.flatMap((action) => action.rights.flatMap((right) => {
    const played = playedBy(bench, action, right.actor);
    return keep(played) ? played : [];
  })));
  return [...keys].flatMap((key) => {
    const place = placeOf.get(key);
    return place === undefined ? [] : [{ key, ...place }];
  }).slice(0, SAMPLED_PER_BENCH);
}

function rightOf(model: BenchModel['model'], action: string, actor: string): Right | undefined {
  return model.actions.find((each) => each.name === action)?.rights.find((right) => right.actor === actor);
}

const GREEN_BENCHES = playedBenchModels().filter(({ runs }) => runs.length > 0 && runs.every((run) => run.status === 'passed'));

describe('a right whose only scenario did not pass, on the real benches', () => {
  for (const bench of GREEN_BENCHES.filter((each) => samplesOf(each, (played) => played.length === 1).length > 0)) {
    for (const [status, because] of [['failed', 'failed'], ['skipped', 'notPlayed']] as const) {
      it(`expects what its scenario writes, not proven, when that scenario is ${status}, every other right unchanged, on ${bench.name}`, () => {
        for (const sole of samplesOf(bench, (played) => played.length === 1)) {
          const after = withScenarioStatus(bench, sole, status).model;
          for (const action of bench.model.actions) {
            for (const before of action.rights) {
              const played = playedBy(bench, action, before.actor);
              const now = rightOf(after, action.name, before.actor);
              if (played.length === 1 && played[0] === sole.key) {
                const expected = expectedOf(bench, action, before.actor, played);
                if (expected.grant === 'unknown') expect(now?.grant, `${action.name} · ${before.actor}`).toBe('unknown');
                else expect(now, `${action.name} · ${before.actor}`).toMatchObject({ grant: 'unproven', expected, unproven: because });
              } else if (!played.includes(sole.key)) expect(now, `${action.name} · ${before.actor}`).toEqual(before);
            }
          }
        }
      });
    }
  }
});

describe('a right one of whose scenarios failed beside others that passed, on the real benches', () => {
  for (const bench of GREEN_BENCHES.filter((each) => samplesOf(each, (played) => played.length > 1).length > 0)) {
    it(`reads the scenarios that passed alone, on ${bench.name}`, () => {
      for (const failing of samplesOf(bench, (played) => played.length > 1)) {
        const after = withScenarioStatus(bench, failing, 'failed').model;
        for (const action of bench.model.actions) {
          for (const before of action.rights) {
            const played = playedBy(bench, action, before.actor);
            // Out of scope, a proven success reads what its run measured, which no written code tells.
            if (played.length < 2 || !played.includes(failing.key) || action.branches.some((branch) => branch.actor === before.actor && branch.scopeRelation === 'outOfScope')) continue;
            const passed = played.filter((key) => key !== failing.key);
            expect(rightOf(after, action.name, before.actor), `${action.name} · ${before.actor}`).toMatchObject(expectedOf(bench, action, before.actor, passed));
          }
        }
      }
    });
  }
});

describe('what a failed scenario leaves elsewhere on the sheet, on the real benches', () => {
  for (const bench of GREEN_BENCHES.filter((each) => samplesOf(each, (played) => played.length === 1).length > 0)) {
    it(`raises no access signal, leaves no code it alone wrote proven, and the cases agree, on ${bench.name}`, () => {
      for (const sole of samplesOf(bench, (played) => played.length === 1)) {
        const after = withScenarioStatus(bench, sole, 'failed').model;
        for (const action of bench.model.actions) {
          const now = after.actions.find((each) => each.name === action.name)!;
          if (action.accessSignal === undefined) expect(now.accessSignal, action.name).toBeUndefined();
          const soleBranches = action.branches.filter((branch) => branch.played.length === 1 && branch.played[0]!.key === sole.key);
          for (const branch of soleBranches) {
            const row = now.contexts.find((context) => contextKeyOf(context) === contextKeyOf(branch));
            const alone = action.branches.filter((each) => each !== branch && contextKeyOf(each) === contextKeyOf(branch));
            for (const outcome of alone.length === 0 ? (row?.outcomes ?? []) : []) expect(outcome.grant, `${action.name} · ${outcome.code}`).toBe('unproven');
          }
          const cases = [...(action.uiCases ?? []), ...action.cases];
          const casesNow = [...(now.uiCases ?? []), ...now.cases];
          for (const entry of casesNow.filter((each, index) => cases[index]?.covered === true && !each.covered)) expect(entry.proof, `${action.name} · ${entry.kind}`).toBe('failed');
          expectTheGridAgrees(bench, action, now, sole);
        }
      }
    });
  }
});

/** On a screen, the case the failed scenario alone wrote and the right it alone gave both say it proved nothing. */
function expectTheGridAgrees(bench: BenchModel, action: ActionEntry, now: ActionEntry, sole: Sampled): void {
  if (action.uiCases === undefined) return;
  const model = bench.facts.analysis.models.find((each) => each.key === sole.key);
  if (model === undefined || !model.actions.includes(action.name)) return;
  const kind = (model.gherkin ?? []).some((step) => step.expectsRefusal === true) ? undefined : model.dependencies.some((dependency) => dependency.failing) ? 'outage' : 'nominal';
  const before = action.uiCases.find((entry) => entry.kind === kind);
  if (kind === undefined || before?.scenarios !== 1 || !before.covered) return;
  expect(now.uiCases?.find((entry) => entry.kind === kind), `${action.name} · ${kind}`).toMatchObject({ covered: false, proof: 'failed' });
  for (const actor of model.actors) {
    if (playedBy(bench, action, actor).length !== 1) continue;
    expect(['unproven', 'unknown'], `${action.name} · ${actor}`).toContain(now.rights.find((right) => right.actor === actor)?.grant);
  }
}
