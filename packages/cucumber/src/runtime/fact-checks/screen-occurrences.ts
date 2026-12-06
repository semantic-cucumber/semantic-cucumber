/** What changed on screen between the start of the When and the check, occurrence by occurrence. */
export interface ScreenOccurrences {
  readonly appeared: readonly unknown[];
  readonly gone: readonly unknown[];
}

/**
 * Rows have no key on screen: a row is what it shows, counted with its twins, so that a second identical toast is new
 * and a row whose text changed is one gone and one new.
 */
export function occurrencesBetween(start: readonly unknown[], now: readonly unknown[]): ScreenOccurrences {
  return { appeared: notMatchedIn(now, start), gone: notMatchedIn(start, now) };
}

function notMatchedIn(items: readonly unknown[], others: readonly unknown[]): unknown[] {
  const left = new Map<string, number>();
  for (const other of others) left.set(contentOf(other), (left.get(contentOf(other)) ?? 0) + 1);
  return items.filter((item) => {
    const remaining = left.get(contentOf(item)) ?? 0;
    if (remaining === 0) return true;
    left.set(contentOf(item), remaining - 1);
    return false;
  });
}

function contentOf(item: unknown): string {
  return JSON.stringify(item, (_key, value: unknown) =>
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : value,
  );
}

interface ReadAsItStands {
  readonly name: string;
  mark(): Promise<unknown>;
  since(mark: unknown): Promise<unknown>;
}

type Measured = 'appeared' | 'gone';

const MEASURED: Readonly<Record<Measured, WeakMap<object, ReadAsItStands>>> = { appeared: new WeakMap(), gone: new WeakMap() };

const AT_START = Symbol('atStart');

const ON_SCREEN = new WeakSet<object>();
const JOURNALS_CHECKED_FOR_A_CHANGE = new WeakSet<object>();

/**
 * An element read as it stands, measured as a change: its mark is what it shows when the When begins, its delta the
 * occurrences shown since. Everything else is the element's own (its name, description, capture), and one per element,
 * so that the observation reads its start once whatever phrases check it.
 */
export function appearancesOf<Element extends ReadAsItStands>(element: Element): Element {
  return measuredOnScreen(element, element, 'appeared');
}

/**
 * The occurrences gone since the When began. A journal notes only what appears after its mark: what it showed at the
 * start is read from what it shows now, its `visible`.
 */
export function departuresOf<Element extends ReadAsItStands>(element: Element): Element {
  const visible = (element as { readsPresent?: unknown; visible?: ReadAsItStands }).readsPresent === true ? element : (element as { visible?: ReadAsItStands }).visible;
  if (visible === undefined) throw new Error(`${element.name}: nothing reads what it shows now, so nothing of it can be said to disappear.`);
  return measuredOnScreen(element, visible, 'gone');
}

export function isDeparture(delta: unknown): delta is readonly unknown[] {
  return Array.isArray(delta) && Object.prototype.hasOwnProperty.call(delta, AT_START);
}

/** What the element showed when the When began, carried by the occurrences gone: a disappearance needs something there. */
export function shownAtStartOf(gone: unknown): readonly unknown[] {
  return ((gone as Record<symbol, unknown> | null)?.[AT_START] as readonly unknown[] | undefined) ?? [];
}

function measuredOnScreen<Element extends ReadAsItStands>(element: Element, shown: ReadAsItStands, measured: Measured): Element {
  const known = MEASURED[measured].get(element);
  if (known !== undefined) return known as Element;
  const shownNow = async (): Promise<readonly unknown[]> => (await shown.since(await shown.mark())) as readonly unknown[];
  const since = async (start: readonly unknown[]): Promise<readonly unknown[]> => {
    const occurrences = occurrencesBetween(start, await shownNow())[measured];
    if (measured === 'gone') Object.defineProperty(occurrences, AT_START, { value: start });
    return occurrences;
  };
  const onScreen = Object.create(element, {
    readsPresent: { value: undefined },
    form: { value: 'state' },
    mark: { value: shownNow },
    since: { value: since },
  }) as Element;
  MEASURED[measured].set(element, onScreen);
  ON_SCREEN.add(onScreen);
  return onScreen;
}

/** A journal of the screen a phrase checks for what appeared on it: `.appears` on a toaster. */
export function noteChangeCheckedOn(journal: object): void {
  JOURNALS_CHECKED_FOR_A_CHANGE.add(journal);
}

/** Whether a phrase checks what changed on the screen through this system, `.appears` or `.disappears`. */
export function isScreenChangeChecked(system: object): boolean {
  return ON_SCREEN.has(system) || JOURNALS_CHECKED_FOR_A_CHANGE.has(system);
}

/** What the screen shows, measured as a change: an element read as it stands, or a journal of what appeared on it. */
export function isOnScreen(system: object): boolean {
  return ON_SCREEN.has(system) || (system as { semanticFamily?: unknown }).semanticFamily === 'shown';
}
