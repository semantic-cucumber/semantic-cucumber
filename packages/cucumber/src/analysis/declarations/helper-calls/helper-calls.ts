import { argumentsUntilClose } from '../../sources/constant-values';
import { escapeRegExp } from '../../../support/escape-regexp';
import { namesBoundBy, splitParameters } from '../actions';

/** A parameter of a helper as written, with the name it binds, or the names its pattern destructures. */
export interface HelperParameter {
  readonly written: string;
  readonly name?: string;
  readonly destructured?: readonly string[];
}

/** A mock a helper sets through one of its parameters, which the call does not let the analysis follow to a system. */
export interface UnreadHelperMock {
  readonly helper: string;
  readonly parameter: string;
  readonly argument?: string;
}

/** What a call of a helper mocks, its parameters replaced by what the call passes them. */
export interface MocksAtCall<Mode> {
  readonly ops: Map<string, Mode>;
  readonly unread: UnreadHelperMock[];
}

const PATH = /^[\p{L}\p{N}_$]+(?:\.[\p{L}\p{N}_$]+)*$/u;

export function parametersOf(written: string): HelperParameter[] {
  return splitParameters(written).map((parameter) => {
    const trimmed = parameter.trim();
    const names = namesBoundBy(trimmed);
    return /^[{[]/u.test(trimmed) ? { written: trimmed, destructured: names } : { written: trimmed, ...(names[0] === undefined ? {} : { name: names[0] }) };
  });
}

/** The arguments of every call of `helper` in a body, each as written. */
export function callsOf(body: string, helper: string): string[][] {
  const call = new RegExp(String.raw`\b${escapeRegExp(helper)}\s*\(`, 'gu');
  return [...body.matchAll(call)].map((match) => argumentsUntilClose(body, match.index + match[0].length).map((argument) => argument.text));
}

/**
 * The ops a helper mocks, at one of its calls. An op named after a parameter is the system or the operation the call
 * passes it; a name no system bears would otherwise count as one. What the call passes as an expression, or through a
 * pattern, cannot be followed, and is said rather than guessed.
 */
export function mocksAtCall<Mode>(
  helper: string,
  parameters: readonly HelperParameter[],
  ops: ReadonlyMap<string, Mode>,
  passed: readonly string[],
  merged: (previous: Mode | undefined, next: Mode) => Mode,
): MocksAtCall<Mode> {
  const result: MocksAtCall<Mode> = { ops: new Map(), unread: [] };
  const unread = (parameter: string, argument: string | undefined): void => {
    if (!result.unread.some((said) => said.parameter === parameter && said.argument === argument)) result.unread.push({ helper, parameter, ...(argument === undefined ? {} : { argument }) });
  };
  for (const [op, mode] of ops) {
    const root = op.split('.')[0] ?? op;
    const at = parameters.findIndex((parameter) => parameter.name === root || (parameter.destructured ?? []).includes(root));
    if (at < 0) {
      result.ops.set(op, merged(result.ops.get(op), mode));
      continue;
    }
    const parameter = parameters[at]!;
    const argument = passed[at];
    if (parameter.destructured !== undefined || argument === undefined || !PATH.test(argument)) {
      unread(parameter.destructured === undefined ? root : parameter.written, argument);
      continue;
    }
    const followed = `${argument}${op.slice(root.length)}`;
    // Past a system and its operation, the path reads off something else, the World for one: no system bears its head.
    if (followed.split('.').length > 2) unread(root, argument);
    else result.ops.set(followed, merged(result.ops.get(followed), mode));
  }
  return result;
}
