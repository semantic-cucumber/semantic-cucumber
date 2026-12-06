import type { CommandReturn } from '../../../../../../../../model/judgements/project/outputs/command-returns';
import type { BoxFailures } from './box-inputs';
import type { BoxSample } from './box-stage';

export type BoxReturn = CommandReturn<BoxSample>;

/** A command put down whose answer comes back from its output carries its failure there, as an output put down does. */
export function isPutDown(down: BoxFailures, answeredFromOutputs: ReadonlySet<string>, system: string): boolean {
  return down.outputs.includes(system) || (answeredFromOutputs.has(system) && down.inputs.includes(system));
}
