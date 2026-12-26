import { AssertionError } from 'node:assert';
import { inspect } from 'node:util';

export interface ViewAccess {
  readonly read: (key: string | symbol) => unknown;
  readonly name: () => string;
}

const dataOfView = new WeakMap<object, object>();

export function readOnlyView<T extends object>(data: T, { read, name }: ViewAccess): T {
  const refuseWriting = (): never => {
    throw new TypeError(`Cannot write to ${name()}. What was observed in a Then is read-only.`);
  };
  const standIn = shownAsItsData(firstLevelCopyOf(data));
  const view: T = new Proxy(standIn, {
    get: (_standIn, key) => read(key),
    has: (_standIn, key) => Reflect.has(data, key),
    ownKeys: () => Reflect.ownKeys(data),
    getOwnPropertyDescriptor: (_standIn, key) => describedAsOn(standIn, Reflect.getOwnPropertyDescriptor(data, key), key),
    getPrototypeOf: () => Reflect.getPrototypeOf(data),
    set: refuseWriting,
    deleteProperty: refuseWriting,
    defineProperty: refuseWriting,
    setPrototypeOf: refuseWriting,
    preventExtensions: refuseWriting,
  });
  dataOfView.set(view, data);
  return view;
}

// The view stands on a copy, not on the data: the language forbids a view to answer anything but the very value of a
// frozen property, and a driver may freeze its rows. A copy and not an empty value, since Node shows a view by what
// it stands on, in a log as in the message of a failed assertion. Data a driver changes afterwards is still read
// right, and shown as it was.
function firstLevelCopyOf<T extends object>(data: T): T {
  if (Array.isArray(data)) return data.slice() as T;
  // Defined and not assigned: a field computed when read is not read to build the view.
  const fields = Reflect.ownKeys(data).map((key) => [key, { ...Reflect.getOwnPropertyDescriptor(data, key), configurable: true }]);
  return Object.create(Object.getPrototypeOf(data) as object | null, Object.fromEntries(fields) as PropertyDescriptorMap) as T;
}

// Node 26 writes `Proxy(…)` around a view. A value that says how it is shown is written as what it answers: the copy
// answers one of itself, bare. Data that already says how it is shown keeps its own way.
function shownAsItsData<T extends object>(standIn: T): T {
  if (inspect.custom in standIn) return standIn;
  const bare = firstLevelCopyOf(standIn);
  return Object.defineProperty(standIn, inspect.custom, { value: () => bare, enumerable: false, configurable: true });
}

// The language checks what a view describes against what it stands on: a property is told configurable unless the
// copy holds it and cannot lose it, which is the case of the length of an array.
function describedAsOn(standIn: object, described: PropertyDescriptor | undefined, key: string | symbol): PropertyDescriptor | undefined {
  if (described === undefined) return undefined;
  const held = Reflect.getOwnPropertyDescriptor(standIn, key);
  return held?.configurable === false ? { ...described, configurable: false, writable: held.writable } : { ...described, configurable: true };
}

export function dataOf<T>(value: T): T {
  return typeof value === 'object' && value !== null ? ((dataOfView.get(value) as T | undefined) ?? value) : value;
}

/**
 * An assertion of Node ignores how a value says it is shown, and Node 26 then writes `Proxy(…)` around a view, which
 * marks as different every line of an object that differs by one field. Its message is written again from the data.
 */
export function showDataInMessage(failure: unknown): void {
  if (!(failure instanceof AssertionError) || !failure.generatedMessage) return;
  const actual = dataOf(failure.actual);
  const expected = dataOf(failure.expected);
  if (actual === failure.actual && expected === failure.expected) return;
  const written = failure.message;
  const { message } = new AssertionError({ actual, expected, operator: failure.operator });
  // An error may be frozen: assigning to it would throw, and hide the failure of the author's assertion.
  if (!Reflect.set(failure, 'message', message)) return;
  if (typeof failure.stack === 'string') Reflect.set(failure, 'stack', failure.stack.replace(written, () => message));
}
