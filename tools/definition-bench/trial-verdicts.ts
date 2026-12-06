/** The part of Cucumber's JSON report a trial reads. */
export interface CucumberFeature {
  readonly elements?: readonly CucumberScenario[];
}

export interface CucumberScenario {
  readonly name: string;
  readonly tags?: readonly { readonly name: string }[];
  readonly steps?: readonly { readonly result: { readonly status: string; readonly error_message?: string } }[];
}

export type ScenarioOutcome = { readonly status: string; readonly message?: string };

/**
 * - `sound`: passes where the effect happens, fails where it is withheld;
 * - `falseGreen`: passes both, it checks nothing;
 * - `falseRed`: fails both;
 * - `upsideDown`: passes only where the effect is withheld;
 * - `incomplete`: one of the two scenarios is missing.
 */
export type Verdict = 'sound' | 'falseGreen' | 'falseRed' | 'upsideDown' | 'incomplete';

export interface FamilyVerdict {
  readonly family: string;
  readonly verdict: Verdict;
  readonly effect?: ScenarioOutcome;
  readonly withheld?: ScenarioOutcome;
}

const FAMILY_TAG = '@family:';
const TRIALS = ['effect', 'withheld'] as const;
type Trial = (typeof TRIALS)[number];

/** Each family of the report, judged on its two scenarios, in the order the report first names it. */
export function trialVerdicts(report: readonly CucumberFeature[]): FamilyVerdict[] {
  const played = new Map<string, Partial<Record<Trial, ScenarioOutcome>>>();
  for (const scenario of report.flatMap((feature) => feature.elements ?? [])) {
    const family = familyOf(scenario);
    const trial = trialOf(scenario);
    if (family === undefined || trial === undefined) continue;
    played.set(family, { ...played.get(family), [trial]: outcomeOf(scenario) });
  }
  return [...played].map(([family, { effect, withheld }]) => ({
    family,
    verdict: verdictOf(effect, withheld),
    ...(effect === undefined ? {} : { effect }),
    ...(withheld === undefined ? {} : { withheld }),
  }));
}

function familyOf(scenario: CucumberScenario): string | undefined {
  return scenario.tags?.find((tag) => tag.name.startsWith(FAMILY_TAG))?.name.slice(FAMILY_TAG.length);
}

function trialOf(scenario: CucumberScenario): Trial | undefined {
  return TRIALS.find((trial) => scenario.tags?.some((tag) => tag.name === `@${trial}`));
}

/** The first step that did not pass says how the scenario ended; a scenario whose steps all passed passed. */
export function outcomeOf(scenario: CucumberScenario): ScenarioOutcome {
  const stopped = scenario.steps?.find((step) => step.result.status !== 'passed');
  if (stopped === undefined) return { status: 'passed' };
  return { status: stopped.result.status, ...(stopped.result.error_message === undefined ? {} : { message: stopped.result.error_message }) };
}

function verdictOf(effect: ScenarioOutcome | undefined, withheld: ScenarioOutcome | undefined): Verdict {
  if (effect === undefined || withheld === undefined) return 'incomplete';
  const passedWithEffect = effect.status === 'passed';
  const passedWithheld = withheld.status === 'passed';
  if (passedWithEffect && !passedWithheld) return 'sound';
  if (passedWithEffect && passedWithheld) return 'falseGreen';
  return passedWithheld ? 'upsideDown' : 'falseRed';
}
