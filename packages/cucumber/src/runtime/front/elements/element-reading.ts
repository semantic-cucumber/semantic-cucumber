import type { DomProjection, SerializedLocator as Locator } from '@semantic-cucumber/system';
import type { Kind } from './kinds';
import type { ElementTarget, Selector, SelectorOf } from './dom';

/** Options every reading factory takes. */
export interface ElementOptions<T, F extends string = string> {
  readonly description?: string;
  readonly capture?: boolean | string;
  readonly read?: DomProjection['mode'];
  /** Replaces the default reading. Pure and serializable: it runs in the page. */
  readonly data?: (element: Element) => T;
  /** `{ key: sub-selector }`: each key read as the text of its sub-element — the common reading, without code. */
  readonly fields?: Readonly<Record<F, string>>;
}

/** What an element reads: its `fields` as text when given, else its reading `T`. */
export type ReadingOf<T, F extends string> = [F] extends [never] ? T : { readonly [K in F]: string };

/** The name a factory was given, which names its element in a failed state check; none for a locator. */
export function declaredName(target: ElementTarget): Pick<Selector, 'name'> {
  return typeof target === 'string' ? { name: target } : {};
}

/**
 * A reading written by the lib, turned into a function from its source. Kept as source because a
 * bundler may inject helpers into a compiled function, and this one runs in the page.
 */
export function reading<T>(source: string): (element: Element) => T {
  return new Function(`return (${source})`)() as (element: Element) => T;
}

/** `{ key: sub-selector }` → each key read as the text of its sub-element. */
function fieldsReading(fields: Readonly<Record<string, string>>): (element: Element) => Record<string, string> {
  return reading(
    `(element) => { const fields = ${JSON.stringify(fields)}; const row = {}; ` +
      "for (const key of Object.keys(fields)) { const node = element.querySelector(fields[key]); " +
      "row[key] = node ? (node.textContent || '').trim() : ''; } return row; }",
  );
}

export function selectorOf<K extends Kind, T, F extends string = never>(
  kind: K,
  select: Locator,
  data: (element: Element) => T,
  options: ElementOptions<T, F>,
  extra: Pick<Selector, 'items' | 'gestures' | 'rows' | 'name' | 'shownWhen'> = {},
): SelectorOf<K, NoInfer<ReadingOf<T, F>>> {
  const given = options.fields === undefined ? undefined : (fieldsReading(options.fields) as (element: Element) => T);
  return <SelectorOf<K, ReadingOf<T, F>>>{
    kind,
    select,
    data: options.data ?? given ?? data,
    ...(options.capture === undefined ? {} : { capture: options.capture }),
    ...(options.description === undefined ? {} : { description: options.description }),
    ...(options.read === undefined ? {} : { read: options.read }),
    ...extra,
  };
}
