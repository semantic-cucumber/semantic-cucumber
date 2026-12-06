import type { DomProjection, SerializedLocator } from './browser-client';

/**
 * Replay capture of a front scenario: DOM keyframes captured during the run,
 * from which the report replays the scenario. The DOM is real; the gesture between two keyframes
 * is synthesized later from the semantic action — hence only its verb and target travel here.
 */

/** A primitive gesture the replay can animate. */
export type ReplayVerb = 'click' | 'fill' | 'select' | 'check' | 'uncheck' | 'hover' | 'focus' | 'clear' | 'press' | 'dragTo' | 'navigate' | 'receive';

export interface ReplayBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Where the gesture landed, within the keyframe taken just before it (same instant, same DOM). */
export interface ReplayTarget {
  /** The element's id in the serialized snapshot — lets the replay find it in the rebuilt DOM. */
  readonly nodeId?: number;
  /** Viewport coordinates, a fallback when the node id is missing. */
  readonly box?: ReplayBox;
}

export interface ReplayGesture {
  readonly verb: ReplayVerb;
  /** The typed text, chosen option, pressed key, absolute URL navigated to or event received — what the replay types, selects or shows. */
  readonly value?: string;
  /** Empty for a key press (it acts on the focused element), a navigation (it goes through the address bar) and an event received (it comes from outside the page). */
  readonly target: ReplayTarget;
  /** Where a drag drops, located in the same keyframe as its source. */
  readonly destination?: ReplayTarget;
  /** How the test designated the target — what the replay names it by (`button "New task"`). */
  readonly targetLocator?: SerializedLocator;
  readonly destinationLocator?: SerializedLocator;
  /** For an event received: how it reached the page (`'WebSocket'`), when the transport says so. */
  readonly channel?: string;
}

export interface DomKeyframe {
  /** `gesture`: taken before a gesture; `outcome`: taken after an assertion succeeded or failed. */
  readonly moment: 'gesture' | 'outcome';
  readonly gesture?: ReplayGesture;
  readonly url: string;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly scroll: { readonly x: number; readonly y: number };
  /** The serialized DOM, opaque to the lib: only the replay knows its format. */
  readonly snapshot: unknown;
  /** On an outcome keyframe: the elements the assertion read — real evidence, not illustration. */
  readonly highlights?: readonly ReplayHighlight[];
  /** The action elements visible on screen at that instant: what the user could have done. */
  readonly interactives?: readonly ReplayInteractive[];
  /** What the screen told beside its inventory; none when the page was not asked. */
  readonly screen?: ReplayScreenFacts;
}

/** What a screen tells beside the actions it lists: said by the page, where a snapshot cannot be asked. */
export interface ReplayScreenFacts {
  /** The roots of the declared scopes the document holds; none when the page could not tell. */
  readonly scopeRoots?: readonly string[];
  /** The inventory kept only its first elements. */
  readonly cut?: true;
  /** The actions shown in open shadow roots, which the inventory does not list. */
  readonly inShadow?: number;
}

/**
 * An element the user can act on, as the page showed it. Listed in the page, where the browser knows
 * what is visible and what an element is called — a snapshot knows neither.
 */
export interface ReplayInteractive extends ReplayTarget {
  /** The ARIA role, explicit or implied by the tag (`button`, `link`, `textbox`…). */
  readonly role: string;
  /** The accessible name, whitespace collapsed; empty when the element has none. */
  readonly name: string;
  /** The nearest container that gives it a context: `dialog « Edit task »`, `tablist`. */
  readonly container?: string;
  /**
   * Where the element stands in the page, whatever the data around it: a digest of its path without
   * indexes. The copies of a row's « Edit » share it, from one screen to the next.
   */
  readonly structure: string;
  /**
   * For an option, the list it is a choice of, which the options of that list share: where the field that controls the
   * list stands, or the list itself when it has a name. Absent for a list the page tells apart by neither. For a radio,
   * its group: the element of role radiogroup holding it, or else what holds the radios of its name and form owner
   * (the document without a form), with that name, its numbers masked. For a page number of a pagination, the
   * pagination, prefixed `pages:`.
   */
  readonly choiceOf?: string;
  /** Each ancestor from the body down, by a fingerprint of its signature and its rank among its like, dot-separated. */
  readonly chain?: string;
  /** The depths of the blocks where this screen parts it from another element of its place, as rows of a list. */
  readonly rows?: readonly number[];
  /** The depths of the blocks where this screen parts it from another element of its place, as blocks of one row. */
  readonly cells?: readonly number[];
  /** This screen shows it as an entry of a menu: alone in its block, among blocks alike that hold one action each. */
  readonly entry?: true;
  readonly disabled?: true;
  readonly testId?: string;
  /** The containers the pages declare by a selector that this element stands in; absent when none was looked for. */
  readonly inside?: readonly string[];
  /** The targets the pages declare by CSS that select this very element; absent when none was looked for. */
  readonly selectedBy?: readonly string[];
  /** For each scope root the pages declare that holds this element, how many levels up it stands; absent when none was looked for. */
  readonly scopes?: Readonly<Record<string, number>>;
  /** The open dialog or menu it stands in, rendered apart from the page that opens it. */
  readonly overlay?: ReplayOverlay;
  /** The gesture this keyframe was taken before lands on this element. */
  readonly acted?: true;
}

/**
 * An element an assertion read. `matched`: the assertion retained this very row; otherwise the
 * element only belongs to the zone the step read — shown as such, never as the verified one.
 */
export interface ReplayHighlight extends ReplayTarget {
  readonly matched: boolean;
}

/**
 * What an assertion read on screen: the DOM projection it consulted and, when the assertion says
 * so, the projected items that matched. Without items, every element the projection selects counts.
 */
export interface OutcomeHighlight {
  readonly projection: DomProjection;
  readonly items?: readonly unknown[];
}

/**
 * The resources the snapshots point to (fonts, images, stylesheets), collected during the run so
 * the report replays offline: a report opened after the app is stopped must never show a broken page.
 */
export interface ReplayAssets {
  /** Asset URL → content hash. Several URLs may share one content. */
  readonly byUrl: Readonly<Record<string, string>>;
  /** Content hash → the content itself, stored once. */
  readonly contents: Readonly<Record<string, { readonly contentType: string; readonly base64: string }>>;
  /** URLs a snapshot references but that could not be collected — to be shown, never hidden. */
  readonly missing: readonly string[];
}

export interface ReplayOverlay {
  readonly role: string;
  readonly name: string;
  readonly trigger?: { readonly role: string; readonly name: string; readonly testId?: string };
}

/** What a browser client offers when replay capture is enabled. */
export interface ReplayCapture {
  /** Receives the keyframe the client takes before each gesture. */
  onKeyframe(listener: (keyframe: DomKeyframe) => void): void;
  /** Receives each target a scenario waited for without acting on it: no keyframe, the next gesture shows the screen. */
  onLandmark(listener: (locator: SerializedLocator, url: string) => void): void;
  /** The CSS of the containers the pages declare and only the page can tell: each inventoried element says which it is in. */
  noteContainers?(selectors: readonly string[]): void;
  /** The CSS of the targets the pages declare: each inventoried element says which select it. */
  noteTargets?(selectors: readonly string[]): void;
  /** The CSS of the scope roots the pages declare: each inventoried element says how far up each one holding it stands. */
  noteScopes?(selectors: readonly string[]): void;
  /** Takes the keyframe before an event is pushed to the page: a scenario's input that is no gesture of the user's. */
  beforeEventReceived(eventName: string, channel?: string): Promise<void>;
  /** Takes a keyframe now — after an assertion — marking what it read. Undefined when the page cannot be captured. */
  captureOutcome(highlights?: readonly OutcomeHighlight[]): Promise<DomKeyframe | undefined>;
  /** The assets collected so far, once every pending download has settled. */
  assets(): Promise<ReplayAssets>;
  /**
   * The app's default page, captured when the browser opened on it — where a scenario starts from
   * before its first navigation. Undefined when it could not be captured.
   */
  startingPage(): DomKeyframe | undefined;
}
