/** A dependency a scenario declares, with the operations it calls and whether each reads or writes. */
export interface DeclaredDependency {
  readonly system: string;
  readonly ops?: readonly string[];
  readonly kinds?: Readonly<Record<string, 'query' | 'command'>>;
  /** The key a run names each of `ops` with. */
  readonly keys?: Readonly<Record<string, string>>;
  /** Those of `ops` the scenario puts down. */
  readonly downOps?: readonly string[];
}

/** An output a scenario expects, finer than its system when it names a key. */
export interface ExpectedOutput {
  readonly system: string;
  readonly key?: string;
  readonly family?: string;
}

interface CapturedExchanges {
  readonly samples?: readonly string[];
}

/**
 * What comes back to the use case from one of its outputs: the answer of a command the scenario stubs, or the failure
 * of an external API it puts down. The library cannot say the application reads it: a Box draws it dashed.
 */
export interface CommandReturn<Payload> {
  readonly system: string;
  /** The key of the output it leaves from, when that output names one. */
  readonly key?: string;
  /** The status the run saw; none without a run. */
  readonly status?: number;
  readonly down: boolean;
  readonly payloads: readonly Payload[];
}

function commandsOf(dependency: DeclaredDependency): string[] {
  return (dependency.ops ?? []).filter((op) => dependency.kinds?.[op] === 'command');
}

/** The systems whose stubbed commands come back from their output rather than stand among the inputs. */
export function answeredFromOutputsOf(inputs: readonly DeclaredDependency[], outputs: readonly ExpectedOutput[]): ReadonlySet<string> {
  return new Set(inputs.filter((input) => commandsOf(input).length > 0 && outputs.some((output) => output.system === input.system)).map((input) => input.system));
}

/** A command whose answer comes back from its output is drawn there: its system stays an input only for what it is queried. */
export function inputsLeftOf<Input extends DeclaredDependency>(inputs: readonly Input[], answeredFromOutputs: ReadonlySet<string>): Input[] {
  return inputs.flatMap((input) => {
    if (!answeredFromOutputs.has(input.system)) return [input];
    const commands = commandsOf(input);
    const queried = (input.ops ?? []).filter((op) => !commands.includes(op));
    return queried.length > 0 ? [{ ...input, ops: queried }] : [];
  });
}

/**
 * Whether a call of the run stands on the tile of this input. A query of its system does, declared or not. A command
 * does only while the input keeps it: one that left for the outputs, or that the input never read, is drawn there.
 * An input that knows no key (a database, a system named whole) takes every call of its system.
 */
export function readsCall(input: DeclaredDependency, call: { readonly system: string; readonly kind?: 'query' | 'command' }): boolean {
  if (!call.system.startsWith(`${input.system}:`)) return false;
  if (call.kind !== 'command' || input.keys === undefined) return true;
  return (input.ops ?? []).some((op) => input.keys?.[op] === call.system);
}

/** An input is put down by an operation it keeps: the failure of a command that left for the outputs is drawn there. */
export function isInputDown(input: DeclaredDependency): boolean {
  return (input.downOps ?? []).some((op) => (input.ops ?? []).includes(op));
}

/** The answers of the commands the scenario stubs, then the failures of the external APIs it puts down among the outputs. */
export function returnsOf<Output extends ExpectedOutput, Payload extends CapturedExchanges>(
  outputs: readonly Output[],
  answeredFromOutputs: ReadonlySet<string>,
  putDown: (system: string) => boolean,
  payloadsOf: (output: Output) => readonly Payload[],
): CommandReturn<Payload>[] {
  const seen = new Set<string>();
  return outputs.flatMap((output) => {
    const down = putDown(output.system);
    const identity = `${output.system}|${output.key ?? ''}`;
    if (seen.has(identity) || !(answeredFromOutputs.has(output.system) || (down && output.family === 'partner'))) return [];
    seen.add(identity);
    const payloads = payloadsOf(output);
    const status = responseStatusOf(payloads);
    return [{ system: output.system, ...(output.key === undefined ? {} : { key: output.key }), ...(status === null ? {} : { status }), down, payloads }];
  });
}

function responseStatusOf(payloads: readonly CapturedExchanges[]): number | null {
  for (const payload of payloads) {
    for (const text of payload.samples ?? []) {
      try {
        const code: unknown = (JSON.parse(text) as { responseStatus?: unknown } | null)?.responseStatus;
        if (typeof code === 'number') return code;
      } catch {
        continue;
      }
    }
  }
  return null;
}
