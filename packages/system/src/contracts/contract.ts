import { isPlainObject } from '../core/plain-object';

/**
 * One check of an engine against the port of its model: a sentence, and what proves it.
 *
 * A contract is a list of cases, not a test file: the library depends on no test runner, so the
 * engine's author plays the cases in theirs —
 * `for (const check of sqlEngineContract(…)) it(check.name, check.run)`.
 * The cases share the store and run in order; each one starts from what it cleans itself.
 */
export interface ContractCase {
  readonly name: string;
  run(): Promise<void>;
}

/** Fails a case with the sentence of what the engine got wrong. */
export function expectThat(condition: boolean, failure: string): void {
  if (!condition) throw new Error(failure);
}

/** Fails a case unless two values are the same data, whatever the order of their keys. */
export function expectSame(actual: unknown, expected: unknown, what: string): void {
  const [got, wanted] = [canonical(actual), canonical(expected)];
  expectThat(got === wanted, `${what}: expected ${wanted}, got ${got}.`);
}

/** Fails a case when the engine read an instance of a class: a check verifies what it reads field by field, on each object. */
export function expectPlainObjects(read: readonly unknown[], what: string): void {
  const other = read.find((element) => !isPlainObject(element));
  if (other === undefined) return;
  const shape = typeof other !== 'object' || other === null ? String(other) : `an instance of ${other.constructor?.name ?? 'a class'}`;
  throw new Error(`A ${what} read back is ${shape}. An engine reads plain objects, each of which a check can then verify.`);
}

/** Retries an expectation until it holds or the time runs out — for what arrives asynchronously. */
export async function eventually(expectation: () => void | Promise<void>, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      await expectation();
      return;
    } catch (error) {
      if (Date.now() >= deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
}

/** A JSON text whose object keys are sorted, so that `{ a, b }` and `{ b, a }` compare equal. */
function canonical(value: unknown): string {
  return JSON.stringify(sortedKeys(value));
}

function sortedKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortedKeys);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, sortedKeys((value as Record<string, unknown>)[key])]),
  );
}
