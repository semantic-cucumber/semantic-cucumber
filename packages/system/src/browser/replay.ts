import type { Adapters } from '../adapters';
import type { DomProjection, SerializedLocator } from './browser-client';

/**
 * Replay capture of a front scenario: DOM keyframes captured during the run,
 * from which the report replays the scenario. The DOM is real; the gesture between two keyframes
 * is synthesized later from the semantic action — hence only its verb and target travel here.
 */

export type ReplayVerb = Adapters.ReplayVerb;

export interface ReplayBoxShape {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export type ReplayBox = Adapters.ReplayBox;

export interface ReplayTargetShape {
  /** The element's id in the serialized snapshot — lets the replay find it in the rebuilt DOM. */
  readonly nodeId?: number;
  /** Viewport coordinates, a fallback when the node id is missing. */
  readonly box?: ReplayBox;
}

export type ReplayTarget = Adapters.ReplayTarget;

export interface ReplayGestureShape {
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

export type ReplayGesture = Adapters.ReplayGesture;

export interface DomKeyframeShape {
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

export type DomKeyframe = Adapters.DomKeyframe;

export interface ReplayScreenFactsShape {
  /** The roots of the declared scopes the document holds; none when the page could not tell. */
  readonly scopeRoots?: readonly string[];
  /** The inventory kept only its first elements. */
  readonly cut?: true;
  /** The actions shown in open shadow roots, which the inventory does not list. */
  readonly inShadow?: number;
}

export type ReplayScreenFacts = Adapters.ReplayScreenFacts;

export interface ReplayInteractiveShape extends ReplayTarget {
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

export type ReplayInteractive = Adapters.ReplayInteractive;

export interface ReplayHighlightShape extends ReplayTarget {
  readonly matched: boolean;
}

export type ReplayHighlight = Adapters.ReplayHighlight;

export interface OutcomeHighlightShape {
  readonly projection: DomProjection;
  readonly items?: readonly unknown[];
}

export type OutcomeHighlight = Adapters.OutcomeHighlight;

export interface ReplayAssetsShape {
  /** Asset URL → content hash. Several URLs may share one content. */
  readonly byUrl: Readonly<Record<string, string>>;
  /** Content hash → the content itself, stored once. */
  readonly contents: Readonly<Record<string, { readonly contentType: string; readonly base64: string }>>;
  /** URLs a snapshot references but that could not be collected — to be shown, never hidden. */
  readonly missing: readonly string[];
}

export type ReplayAssets = Adapters.ReplayAssets;

export interface ReplayOverlayShape {
  readonly role: string;
  readonly name: string;
  readonly trigger?: { readonly role: string; readonly name: string; readonly testId?: string };
}

export type ReplayOverlay = Adapters.ReplayOverlay;

export interface ReplayCaptureShape {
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
  beforeMessageReceived(eventName: string, channel?: string): Promise<void>;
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

export type ReplayCapture = Adapters.ReplayCapture;
