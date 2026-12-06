import type { SystemDown } from '../../../../../../../../model/dependencies/dependency-outage';
import { readsCall, type DeclaredDependency } from '../../../../../../../../model/judgements/project/outputs/command-returns';

type BoxInput = DeclaredDependency;

interface ConsumedCall {
  readonly system: string;
  readonly kind?: 'query' | 'command';
}

interface SeededState {
  readonly system: string;
}

export interface BoxInputs<Input extends BoxInput, Call extends ConsumedCall, Seeded extends SeededState> {
  /** Each declared dependency with what the run read of it. */
  readonly dependencies: readonly { readonly input: Input; readonly payloads: readonly (Call | Seeded)[] }[];
  readonly seeded: readonly Seeded[];
  /** The queries the act read that no dependency declares. */
  readonly consumed: readonly Call[];
}

/** The analysis names the bare system (`db:products`), the run its slice (`db:products.product.created`). */
function seededMatchesInput(input: BoxInput, state: SeededState): boolean {
  return state.system === input.system || state.system.startsWith(`${input.system}.`) || state.system.startsWith(`${input.system} `);
}

/**
 * What the Box draws as the inputs of a scenario: the run's reads hung on their declared dependency, then what is
 * left. A command left over is something the act sent, already among the outputs: never an input.
 */
export function boxInputsOf<Input extends BoxInput, Call extends ConsumedCall, Seeded extends SeededState>(
  inputs: readonly Input[],
  consumed: readonly Call[],
  seeded: readonly Seeded[],
): BoxInputs<Input, Call, Seeded> {
  const attached = new Set<Call>();
  const attachedSeeded = new Set<Seeded>();
  const dependencies = inputs.map((input) => {
    const calls = consumed.filter((call) => readsCall(input, call));
    calls.forEach((call) => attached.add(call));
    const states = seeded.filter((state) => seededMatchesInput(input, state));
    states.forEach((state) => attachedSeeded.add(state));
    return { input, payloads: [...calls, ...states] };
  });
  return {
    dependencies,
    seeded: seeded.filter((state) => !attachedSeeded.has(state)),
    consumed: consumed.filter((call) => !attached.has(call) && call.kind !== 'command'),
  };
}

export interface BoxFailures {
  readonly inputs: readonly string[];
  readonly outputs: readonly string[];
  readonly added: readonly SystemDown[];
}

/**
 * A mail box put down is no input, the act only writing to it: its failure goes on the output expected of it, else on
 * a tile of its own — unless the outputs already show it, a failed write the run observed or an absence asserted.
 */
export function boxFailuresOf(
  scenario: { readonly inputs: readonly { readonly system: string }[]; readonly failures: readonly SystemDown[] },
  outputSystems: readonly string[],
  shownSystems: readonly string[] = [],
): BoxFailures {
  const { failures } = scenario;
  const inputSystems = new Set(scenario.inputs.map((input) => input.system));
  const notAnInput = failures.filter((failure) => !inputSystems.has(failure.system));
  return {
    inputs: failures.filter((failure) => inputSystems.has(failure.system)).map((failure) => failure.system),
    outputs: notAnInput.filter((failure) => outputSystems.includes(failure.system)).map((failure) => failure.system),
    added: notAnInput.filter((failure) => !outputSystems.includes(failure.system) && !shownSystems.includes(failure.system)),
  };
}

/** A model frozen before the report read the runs for its failures took each one for met. */
export function downTileKey(scenario: { readonly failures: readonly SystemDown[] }, system: string): 'box.down' | 'box.downNeverMet' | 'box.downUnverified' {
  const outage = scenario.failures.find((failure) => failure.system === system)?.outage;
  return outage === 'missed' ? 'box.downNeverMet' : outage === 'unverified' ? 'box.downUnverified' : 'box.down';
}
