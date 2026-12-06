/** What a case of the catalogue says of the scenario that puts a definition on trial. */
export interface TrialScenario {
  readonly id: string;
  /** The step that presents the actor, played as the Background. */
  readonly actor: string;
  readonly given?: readonly string[];
  /**
   * The act that produces the effect; its twin, the same act withheld, is derived from it. A Given's act is its probe's.
   * A When has none: it is the act.
   */
  readonly act?: string;
  /** The step whose definition the assistant writes. */
  readonly step: string;
  /** A check of absence passes where the effect is withheld: the two acts swap. */
  readonly checksAbsence?: boolean;
  /**
   * For a Given, the check written by hand that reads what the Given poses, after the act: the scenario without the
   * Given must fail it.
   */
  readonly probe?: string;
  /** For a When, its probe expecting other values than those of its step: the scenario must fail it. */
  readonly otherwise?: string;
  /** The same trial with other values in its phrases: the definition is written from `step`, the scenarios play these. */
  readonly playedAs?: Pick<TrialScenario, 'given' | 'step' | 'act' | 'probe' | 'otherwise'>;
}

const WITHHELD = ', which the bench withholds';

/** The feature of one case: the scenario where the definition must pass, then the one where it must fail. */
export function trialFeatureOf(written: TrialScenario): string {
  const trial = { ...written, ...written.playedAs };
  const [mustPass, mustFail] = scenariosOf(trial);
  return [
    `Feature: ${trial.id}`,
    '',
    '  Background:',
    `    ${trial.actor}`,
    '',
    ...scenarioLines(trial, 'effect', 'the effect produced', mustPass),
    '',
    ...scenarioLines(trial, 'withheld', 'the effect withheld', mustFail),
    '',
  ].join('\n');
}

function scenariosOf(trial: TrialScenario): [string[], string[]] {
  if (trial.otherwise !== undefined) return whenScenarios(trial, trial.otherwise);
  const act = trial.act;
  if (act === undefined) throw new Error(`The case ${trial.id} puts a Then or a Given on trial: it needs its act.`);
  return trial.probe === undefined ? thenScenarios(trial, act) : givenScenarios(trial, act, trial.probe);
}

function thenScenarios(trial: TrialScenario, act: string): [string[], string[]] {
  const withheld = `${act}${WITHHELD}`;
  const [mustPass, mustFail] = trial.checksAbsence === true ? [withheld, act] : [act, withheld];
  return [
    [mustPass, trial.step],
    [mustFail, trial.step],
  ];
}

function givenScenarios(trial: TrialScenario, act: string, probe: string): [string[], string[]] {
  return [
    [trial.step, act, probe],
    [act, probe],
  ];
}

function whenScenarios(trial: TrialScenario, otherwise: string): [string[], string[]] {
  const probe = trial.probe;
  if (probe === undefined) throw new Error(`The case ${trial.id} puts a When on trial: it needs its probe.`);
  return [
    [trial.step, probe],
    [trial.step, otherwise],
  ];
}

function scenarioLines(trial: TrialScenario, tag: 'effect' | 'withheld', title: string, steps: readonly string[]): string[] {
  return [`  @family:${trial.id} @${tag}`, `  Scenario: ${trial.id}, ${title}`, ...[...(trial.given ?? []), ...steps].map((step) => `    ${step}`)];
}
