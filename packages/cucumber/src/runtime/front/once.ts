import { retrying } from '@semantic-cucumber/system';
import type { OnScreen } from '../steps/semantic-operations/phrase-chains';
import type { AnyObservable, ScenarioObservation } from '../observation/observation';

/** When to read an absence on screen: once this element has come, the page has drawn what it draws with it. */
export interface OnceShown {
  readonly onceShown: object;
}

export const once = {
  /**
   * Waits for an element the `When` brings or changes, then reads the absence once. Without a `When` before the check,
   * it waits for the element to be shown.
   */
  shown(element: OnScreen<unknown>): OnceShown {
    return { onceShown: element };
  },
};

export function isOnceShown(value: unknown): value is OnceShown {
  return typeof (value as Partial<OnceShown> | null)?.onceShown === 'object';
}

export const ANCHOR_BUDGET_MS = 5_000;

interface ReadNow {
  mark(): Promise<unknown>;
  since(mark: unknown): Promise<readonly unknown[]>;
  visible?: () => Promise<boolean>;
}

/** An element read as it stands, or a journal that reads what it shows now by `visible`. */
export type AnchorElement = (ReadNow & { readonly readsPresent: true }) | { readonly readsPresent?: false; readonly visible: ReadNow };

export interface Anchor {
  readonly name: string;
  readonly element: AnchorElement;
  /** What appeared on it since the `When` began. */
  readonly change: AnyObservable;
}

export async function waitForAnchor(anchor: Anchor, observation: () => ScenarioObservation): Promise<void> {
  await retrying(async () => {
    const current = observation();
    if (!current.hasMarked(anchor.change)) {
      if (!(await isShownNow(anchor))) throw new Error(`once.shown: "${anchor.name}" was not shown.`);
    } else if ((await current.changeWithoutVerifying<readonly unknown[]>(anchor.change)).length === 0) {
      throw new Error(await nothingCame(anchor));
    }
  }, ANCHOR_BUDGET_MS);
}

async function isShownNow(anchor: Anchor): Promise<boolean> {
  const { element } = anchor;
  const shown = element.readsPresent === true ? element : element.visible;
  if (typeof shown.visible === 'function' && !(await shown.visible())) return false;
  return (await shown.since(await shown.mark())).length > 0;
}

async function nothingCame(anchor: Anchor): Promise<string> {
  if (!(await isShownNow(anchor))) return `once.shown: "${anchor.name}" was not shown.`;
  return (
    `once.shown: "${anchor.name}" neither appeared nor changed during this When, so it does not tell that the page is ready. ` +
    'Name an element the page draws after the act.'
  );
}
