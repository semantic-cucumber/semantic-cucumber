import { ParameterType, ParameterTypeRegistry, RegularExpression } from '@cucumber/cucumber-expressions';
import type { Actor } from '../../../src/runtime/actors/actor';
import { ActorTypeRegistry, type ActorConstructor } from '../../../src/runtime/actors/actor-registry';
import { actorsOf } from '../../../src/runtime/actors/actor-parameter';
import { PhraseCompilation, type PhraseStep, type StepDefinitionConfig } from '../../../src/runtime/steps/phrase-step';
import { ScenarioClock } from '../../../src/vocabulary/time/scenario-clock';
import { builtInSlotTypes } from '../../../src/vocabulary/slots/built-in-slot-types';
import { chainedSlotTypes, cucumberSlotTypes, type SlotTypeCatalog } from '../../../src/vocabulary/slots/slot-types';
import { librarySlotTypes } from '../../../src/runtime/actors/actor-slot-types';

/** A DataTable as Cucumber builds one: the lib reads it by its `hashes()`. */
export function dataTable(rows: readonly Record<string, string>[]): { hashes(): Record<string, string>[]; raw(): string[][] } {
  return { hashes: () => rows.map((row) => ({ ...row })), raw: () => rows.map((row) => Object.values(row)) };
}

interface Registration {
  readonly args: unknown[];
  readonly config: StepDefinitionConfig;
}

/**
 * Registers semantic steps as Cucumber does, compiles their phrases as `finalize` does, and plays
 * a Gherkin text through the compiled regex and the code's arity, exactly as Cucumber calls it.
 */
export function stepHarness(options: { actors?: Record<string, ActorConstructor<Actor>>; suiteTypes?: readonly ParameterType<unknown>[] } = {}) {
  const registry = new ParameterTypeRegistry();
  for (const type of options.suiteTypes ?? []) registry.defineParameterType(type);
  const actorTypes = new ActorTypeRegistry();
  for (const [name, Class] of Object.entries(options.actors ?? {})) actorTypes.define(name, Class);

  const catalog: SlotTypeCatalog = chainedSlotTypes(
    librarySlotTypes({ types: actorTypes, enter: (world) => actorsOf(world, actorTypes) }),
    cucumberSlotTypes(registry),
    builtInSlotTypes(new ScenarioClock()),
  );
  const compilation = new PhraseCompilation();
  const registered: Registration[] = [];
  let compiled = false;

  const define = ((...args: unknown[]) => {
    registered.push({ args, config: { pattern: args[0], uri: 'steps/test.steps.ts', line: registered.length + 1 } });
  }) as (...args: never[]) => void;

  const phrases = { track: (step: PhraseStep) => compilation.track(step, registered[registered.length - 1]?.config) };

  const compile = (): void => {
    if (compiled) return;
    compilation.compileAll(catalog);
    compiled = true;
  };

  /** The code Cucumber received for the n-th registration. */
  const codeOf = (index = registered.length - 1): ((...args: unknown[]) => unknown) => {
    const registration = registered[index];
    if (registration === undefined) throw new Error(`no registration #${index}`);
    return registration.args[registration.args.length - 1] as (...args: unknown[]) => unknown;
  };

  /** Plays `text` against the n-th registration, with an optional DataTable or DocString. */
  const play = async (text: string, attachment?: unknown, world: object = {}, index = registered.length - 1): Promise<unknown> => {
    compile();
    const registration = registered[index];
    if (registration === undefined) throw new Error(`no registration #${index}`);
    const pattern = registration.config.pattern;
    if (!(pattern instanceof RegExp)) throw new Error(`#${index} was not compiled: ${String(pattern)}`);

    const captured = new RegularExpression(pattern, registry).match(text);
    if (captured === null) throw new Error(`"${text}" does not match ${pattern}`);
    const parameters: unknown[] = captured.map((argument) => argument.getValue(world));
    if (attachment !== undefined) parameters.push(attachment);

    return runAsCucumber(codeOf(index), parameters, world);
  };

  return { define, phrases, registered, compile, play, codeOf, actorTypes, compilation, world: () => ({}) as object };
}

/** Cucumber's `StepRunner` and `UserCodeRunner`: arity check, then callback or promise style. */
export function runAsCucumber(code: (...args: unknown[]) => unknown, parameters: readonly unknown[], world: object): Promise<unknown> {
  const valid = [parameters.length, parameters.length + 1];
  if (!valid.includes(code.length)) {
    return Promise.reject(new Error(`function has ${code.length} arguments, should have ${valid.join(' or ')}`));
  }

  return new Promise((resolve, reject) => {
    const args = [...parameters, (error: unknown, result: unknown) => (error === undefined || error === null ? resolve(result) : reject(error))];
    let returned: unknown;
    try {
      returned = code.apply(world, args);
    } catch (error) {
      reject(error);
      return;
    }
    const callbackInterface = code.length === args.length;
    const promiseInterface = typeof (returned as { then?: unknown } | undefined)?.then === 'function';
    if (callbackInterface && promiseInterface) reject(new Error('function uses multiple asynchronous interfaces: callback and promise'));
    else if (promiseInterface) (returned as Promise<unknown>).then(resolve, reject);
    else if (!callbackInterface) resolve(returned);
  });
}
