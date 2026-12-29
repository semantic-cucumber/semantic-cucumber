import type { BrowserDriver } from '@semantic-cucumber/system/internal';
import type { Adapters } from '@semantic-cucumber/system/adapters';

const ROW_CHOICE = Symbol.for('semantic-cucumber.row-choice');
const ROW_WAIT_MS = 2000;
const ROW_POLL_MS = 100;

/** What a list declares about its rows: the CSS that reads each field, and the targets a row holds. */
export interface RowsDeclaration<F extends string = string, A extends string = string> {
  readonly fields: Readonly<Record<F, string>>;
  readonly actions: Readonly<Record<A, Adapters.SerializedLocator>>;
}

/** A list handle whose rows hold targets: `row({ name: 'Bob' }).withdraw`. */
export interface ListRows<F extends string, A extends string> {
  row(values: Partial<Record<F, string>>): { readonly [K in A]: Adapters.SerializedLocator };
}

interface RowChoice {
  readonly projection: Adapters.DomProjection;
  readonly list: string;
  readonly values: Readonly<Record<string, string>>;
}

/** A row is found by what its fields read: a list read by a function names no field to find it by. */
export function rowsDeclaration<F extends string, A extends string>(
  fields: Readonly<Record<F, string>> | undefined,
  actions: Readonly<Record<A, Adapters.SerializedLocator>>,
): RowsDeclaration<F, A> {
  if (fields === undefined) {
    throw new Error('UI.components.list(…, { actions }) needs fields: a row is chosen by what its fields read, row({ name: \'Bob\' }).');
  }
  return { fields, actions };
}

/** Gives a list handle its `row()`, when the list declares actions. */
export function withRows<O>(handle: O, scope: Adapters.SerializedLocator, rows: RowsDeclaration | undefined, projection: Adapters.DomProjection, list: string): O {
  if (rows === undefined || typeof handle !== 'object' || handle === null) return handle;
  Object.defineProperty(handle, 'row', {
    configurable: true,
    value: (values: Readonly<Record<string, string>>) => rowTargets(scope, rows, { projection, list, values }),
  });
  return handle;
}

function rowTargets(scope: Adapters.SerializedLocator, rows: RowsDeclaration, choice: RowChoice): Record<string, Adapters.SerializedLocator> {
  const unread = Object.keys(choice.values).filter((field) => !(field in rows.fields));
  if (unread.length > 0) {
    throw new Error(`row(): the list "${choice.list}" reads no field ${unread.join(', ')} — it reads ${Object.keys(rows.fields).join(', ')}.`);
  }
  const row: Adapters.SerializedLocator = {
    ...scope,
    has: Object.entries(choice.values).map(([field, text]) => ({ select: rows.fields[field] ?? '', text })),
  };
  return Object.fromEntries(Object.entries(rows.actions).map(([name, action]) => [name, chosen({ ...action, within: row }, choice)]));
}

// Kept off the enumerable keys: the target stays plain data for the port, the choice only serves the check before it.
function chosen(target: Adapters.SerializedLocator, choice: RowChoice): Adapters.SerializedLocator {
  Object.defineProperty(target, ROW_CHOICE, { value: choice });
  return target;
}

/** Before a gesture on a row's target: the list must show exactly one row holding the values, else the step says why. */
export async function awaitChosenRow(driver: BrowserDriver, target: Adapters.SerializedLocator | undefined): Promise<void> {
  const choice = target === undefined ? undefined : (target as { [ROW_CHOICE]?: RowChoice })[ROW_CHOICE];
  if (choice === undefined) return;
  const reading = driver.state(choice.projection);
  const deadline = Date.now() + ROW_WAIT_MS;
  for (;;) {
    const problem = rowProblem(choice, (await reading.since(null)) as readonly Record<string, string>[]);
    if (problem === undefined) return;
    if (Date.now() >= deadline) throw problem;
    await new Promise((resolve) => setTimeout(resolve, ROW_POLL_MS));
  }
}

function rowProblem(choice: RowChoice, rows: readonly Record<string, string>[]): Error | undefined {
  const holding = rows.filter((row) => Object.entries(choice.values).every(([field, text]) => row[field] === text));
  if (holding.length === 1) return undefined;
  const asked = shown(choice.values);
  if (holding.length > 1) {
    return new Error(`${holding.length} rows of "${choice.list}" hold ${asked}: give row() a field that tells them apart.`);
  }
  const seen = rows.length === 0 ? 'the list shows no row' : `it shows ${rows.map(shown).join(', ')}`;
  return new Error(`no row of "${choice.list}" holds ${asked} — ${seen}.`);
}

function shown(row: Readonly<Record<string, string>>): string {
  return `{ ${Object.entries(row).map(([field, text]) => `${field}: "${text}"`).join(', ')} }`;
}
