import type { MessageKey } from '../../../../../../../../i18n/catalogs';
import type { Translate } from '../../../../../../../../i18n/translate';
import { drawn } from './shown-place';
import { typingBeats, type TypingBeat } from './typing-beats';

export interface ReplayPoint {
  readonly x: number;
  readonly y: number;
}
export interface ReplayRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
export type ReplayBeat =
  | { readonly kind: 'move'; readonly from: ReplayPoint; readonly to: ReplayPoint; readonly duration: number }
  // A press happens wherever the cursor stands — on the option, for a select.
  | { readonly kind: 'press'; readonly duration: number }
  | { readonly kind: 'focus'; readonly duration: number }
  | TypingBeat
  | { readonly kind: 'open'; readonly duration: number }
  | { readonly kind: 'pointOption'; readonly value: string; readonly duration: number }
  | { readonly kind: 'choose'; readonly value: string; readonly duration: number }
  | { readonly kind: 'toggle'; readonly checked: boolean; readonly duration: number }
  | { readonly kind: 'erase'; readonly duration: number }
  | { readonly kind: 'key'; readonly key: string; readonly duration: number }
  // The grabbed element travels with the cursor, from where it was grabbed.
  | { readonly kind: 'grab'; readonly duration: number }
  | { readonly kind: 'drag'; readonly from: ReplayPoint; readonly to: ReplayPoint; readonly duration: number }
  | { readonly kind: 'drop'; readonly duration: number }
  | { readonly kind: 'settle'; readonly duration: number }
  // An event comes from outside the page: announced over it, then drawn in by the app.
  | { readonly kind: 'arrive'; readonly event: string; readonly duration: number };

export interface ReplayGestureShape {
  readonly verb: string;
  readonly value?: string;
  /** The page's address when the gesture starts — what a navigation edits in the address bar. */
  readonly url?: string;
}

/** A navigation in the address bar: what stays of the current address, and what the user types after it. */
export interface ReplayAddressEdit {
  readonly kept: string;
  readonly typed: string;
}

/** A frame as the timeline reads it: how long it lasts depends on what it plays. */
export interface ReplayTimelineFrame {
  readonly moment: string;
  readonly step: number;
  readonly url?: string;
  readonly gesture?: ReplayGestureShape;
  /** A frame the player passes, which takes no time. */
  readonly skipped?: boolean;
}

/** What an outcome frame marked: an element the `Then` read, located where it was captured. */
export interface ReplayMark {
  readonly box?: ReplayRect;
  readonly matched?: boolean;
  readonly nodeId?: number;
  /** The step whose `Then` verified it — on a mark carried from an earlier frame. */
  readonly step?: number;
}

/** A frame as the carry-over of marks reads it. */
export interface ReplayMarkedFrame {
  readonly moment: string;
  readonly step?: number;
  readonly url?: string;
  readonly highlights?: readonly ReplayMark[];
}

/** How the test designated a gesture's target — the shape of a serialized locator, read for its name. */
export interface ReplayLocator {
  readonly kind: string;
  readonly role?: string;
  readonly name?: string;
  readonly value?: string;
}

/** A step's stretch of the scenario, in milliseconds of replay. */
export interface ReplayChapter {
  readonly step: number;
  readonly start: number;
  readonly end: number;
}

export interface ReplayTimeline {
  /** When each frame starts playing, and for how long. */
  readonly starts: readonly number[];
  readonly durations: readonly number[];
  readonly total: number;
  readonly chapters: readonly ReplayChapter[];
}

/** Where a drag drops, and what it carries — the item lands aligned in the zone, held where it was grabbed. */
export interface ReplayDrop {
  readonly destination: ReplayRect;
  readonly carried?: ReplayRect;
}

/**
 * The choreography of a replayed gesture: cursor path, click,
 * focus, keystrokes, option choice. Pure timing and geometry — the report page plays it on the
 * rebuilt DOM. Everything it produces is illustrative: the run recorded the intention (verb,
 * target, value), never the movement.
 */
export function createReplayAnimator(options: { readonly typingDelay?: number } = {}) {
  // A human-looking cadence, close to what `userEvent` reproduces: ~14 characters a second.
  const typingDelay = options.typingDelay ?? 70;
  const PRESS = 170;
  const SETTLE = 280;
  // Long enough to read the hovered hint, the pressed key or the dragged element on its way.
  const DWELL = 700;
  // The page before the event (2 s), the announcement appearing and read, pulsing, then the app taking it in.
  const ARRIVAL = 5800;
  // Long enough to read who signs in, in a change of actor.
  const SIGN_IN_TOLD = 2400;

  const center = (rect: ReplayRect): ReplayPoint => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });

  // Where the cursor aims inside a text field: near its start, where a user clicks to type.
  const fieldAim = (rect: ReplayRect): ReplayPoint => ({ x: rect.x + Math.min(24, rect.width / 4), y: rect.y + rect.height / 2 });

  const distance = (from: ReplayPoint, to: ReplayPoint): number => Math.hypot(to.x - from.x, to.y - from.y);

  const moveDuration = (from: ReplayPoint, to: ReplayPoint): number => Math.round(Math.min(900, Math.max(260, 260 + distance(from, to) * 0.45)));

  const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  /** The cursor at progress `t` (0..1): eased, along a slight arc — a hand never moves in a ruler line. */
  function cursorAt(from: ReplayPoint, to: ReplayPoint, t: number): ReplayPoint {
    const progress = ease(Math.min(1, Math.max(0, t)));
    const bend = Math.min(60, distance(from, to) * 0.12);
    const control = { x: (from.x + to.x) / 2 - ((to.y - from.y) / (distance(from, to) || 1)) * bend, y: (from.y + to.y) / 2 + ((to.x - from.x) / (distance(from, to) || 1)) * bend };
    const inverse = 1 - progress;
    return {
      x: inverse * inverse * from.x + 2 * inverse * progress * control.x + progress * progress * to.x,
      y: inverse * inverse * from.y + 2 * inverse * progress * control.y + progress * progress * to.y,
    };
  }


  /**
   * Whether a target lies, even partly, outside the page's viewport. The tool scrolls such an element
   * into view before acting on it (Playwright does, before every click), a move the replay must show.
   */
  const outOfView = (rect: ReplayRect, viewport: { readonly width: number; readonly height: number }): boolean =>
    rect.y < 0 || rect.x < 0 || rect.y + rect.height > viewport.height || rect.x + rect.width > viewport.width;

  /**
   * Which of the elements a Then verified the replay must bring to the screen: the first one, when none of them
   * is in view, since the tool reads a page without scrolling it. -1 when one is already seen, or there is none.
   */
  const checkToReveal = (rects: readonly ReplayRect[], viewport: { readonly width: number; readonly height: number }): number => {
    const shown = rects.flatMap((rect, index) => (drawn(rect) ? [{ rect, index }] : []));
    return shown.length === 0 || shown.some(({ rect }) => !outOfView(rect, viewport)) ? -1 : shown[0]!.index;
  };

  /** Whether showing `url` after `previousUrl` loads another page — which a browser shows from its top. */
  const loadsNewPage = (previousUrl: string | undefined, url: string): boolean => previousUrl !== undefined && previousUrl !== url;

  /**
   * The elements a captured page had scrolled, and how far: rrweb records it on the node
   * (`rr_scrollTop`/`rr_scrollLeft`). The page a user opens starts at the top; these are where the app
   * — or the user — took it since.
   */
  function scrolledNodes(snapshot: unknown): { readonly nodeId: number; readonly top: number; readonly left: number }[] {
    const scrolled: { nodeId: number; top: number; left: number }[] = [];
    const visit = (node: unknown): void => {
      if (typeof node !== 'object' || node === null) return;
      const { id, attributes, childNodes } = node as { id?: number; attributes?: Record<string, unknown>; childNodes?: unknown[] };
      const top = Number(attributes?.['rr_scrollTop'] ?? 0), left = Number(attributes?.['rr_scrollLeft'] ?? 0);
      if (typeof id === 'number' && (top > 0 || left > 0)) scrolled.push({ nodeId: id, top, left });
      for (const child of childNodes ?? []) visit(child);
    };
    visit(snapshot);
    return scrolled;
  }

  /** A URL as an address bar shows it: without its scheme. */
  const displayedAddress = (url: string): string => url.replace(/^https?:\/\//, '');

  /**
   * The user completes the address rather than retyping it: the current address stays up to the last
   * `/` it shares with the target, and only the rest is typed.
   */
  function addressEdit(currentUrl: string, targetUrl: string): ReplayAddressEdit {
    const current = displayedAddress(currentUrl);
    const target = displayedAddress(targetUrl);
    if (target.startsWith(current)) return { kept: current, typed: target.slice(current.length) };
    let common = 0;
    while (common < current.length && current[common] === target[common]) common++;
    const kept = target.slice(0, target.lastIndexOf('/', common - 1) + 1);
    return { kept, typed: target.slice(kept.length) };
  }


  /**
   * The beats of one gesture, from the cursor's current position to the target and through the act.
   * A key press has no target and moves nothing; a drag needs where it drops, else it is a mere grab;
   * a navigation's target is the end of the address, where the user clicks to complete it.
   */
  function beats(gesture: ReplayGestureShape, from: ReplayPoint, target?: ReplayRect, drop?: ReplayDrop): ReplayBeat[] {
    if (gesture.verb === 'press') return [{ kind: 'key', key: gesture.value ?? '', duration: DWELL }];
    if (gesture.verb === 'receive') return [{ kind: 'arrive', event: gesture.value ?? '', duration: ARRIVAL }];
    if (target === undefined) return [];
    // Playwright gives the focus without moving the mouse: the cursor stays where it was.
    if (gesture.verb === 'focus') return [{ kind: 'focus', duration: 120 }, { kind: 'settle', duration: DWELL }];
    const aim = aimAt(gesture, target);
    const reach: ReplayBeat = { kind: 'move', from, to: aim, duration: moveDuration(from, aim) };
    if (gesture.verb === 'hover') return [reach, { kind: 'settle', duration: DWELL }];
    if (gesture.verb === 'dragTo' && drop !== undefined) return dragBeats(reach, aim, dropPoint(aim, drop));
    const approach: ReplayBeat[] = [reach, { kind: 'press', duration: PRESS }];
    if (gesture.verb === 'navigate') {
      const { kept, typed } = addressEdit(gesture.url ?? '', gesture.value ?? '');
      return [...approach, { kind: 'focus', duration: 120 }, ...typingBeats(kept, typed, typingDelay), { kind: 'key', key: 'Enter', duration: DWELL }];
    }
    if (gesture.verb === 'check' || gesture.verb === 'uncheck') {
      return [...approach, { kind: 'toggle', checked: gesture.verb === 'check', duration: 120 }, { kind: 'settle', duration: SETTLE }];
    }
    if (gesture.verb === 'clear') return [...approach, { kind: 'focus', duration: 120 }, { kind: 'erase', duration: 250 }, { kind: 'settle', duration: SETTLE }];
    if (gesture.verb === 'fill') return [...approach, { kind: 'focus', duration: 120 }, ...typingBeats('', gesture.value ?? '', typingDelay), { kind: 'settle', duration: SETTLE }];
    if (gesture.verb === 'select') {
      const value = gesture.value ?? '';
      return [
        ...approach,
        { kind: 'open', duration: 320 },
        { kind: 'pointOption', value, duration: 420 },
        { kind: 'press', duration: PRESS },
        { kind: 'choose', value, duration: SETTLE },
      ];
    }
    return [...approach, { kind: 'settle', duration: SETTLE }];
  }

  function aimAt(gesture: ReplayGestureShape, target: ReplayRect): ReplayPoint {
    return gesture.verb === 'fill' || gesture.verb === 'clear' ? fieldAim(target) : center(target);
  }

  function dropPoint(grabbedAt: ReplayPoint, drop: ReplayDrop): ReplayPoint {
    if (drop.carried === undefined) return center(drop.destination);
    return { x: drop.destination.x + (grabbedAt.x - drop.carried.x), y: drop.destination.y + (grabbedAt.y - drop.carried.y) };
  }

  // Dragging is slower than reaching: a hand carrying something moves with care.
  function dragBeats(reach: ReplayBeat, grabbedAt: ReplayPoint, dropAt: ReplayPoint): ReplayBeat[] {
    return [
      reach,
      { kind: 'grab', duration: PRESS },
      { kind: 'drag', from: grabbedAt, to: dropAt, duration: Math.round(moveDuration(grabbedAt, dropAt) * 1.6) },
      { kind: 'drop', duration: PRESS },
      { kind: 'settle', duration: SETTLE },
    ];
  }

  const totalDuration = (sequence: readonly ReplayBeat[]): number => sequence.reduce((sum, beat) => sum + beat.duration, 0);

  // Before the page is rebuilt, where the target sits is unknown: a typical reach stands in for it.
  const NOMINAL_FROM: ReplayPoint = { x: 0, y: 0 };
  const NOMINAL_TARGET: ReplayRect = { x: 300, y: 200, width: 120, height: 32 };
  const NOMINAL_DROP: ReplayDrop = { destination: { x: 600, y: 200, width: 120, height: 32 } };

  /** How long a gesture plays, estimated: the real reach depends on where the cursor stands. */
  function estimatedDuration(gesture: ReplayGestureShape): number {
    return totalDuration(beats(gesture, NOMINAL_FROM, NOMINAL_TARGET, NOMINAL_DROP));
  }

  /**
   * The scenario laid out in time: a gesture frame lasts as long as its gesture plays, an outcome as
   * long as the replay pauses on it. Consecutive frames of a step make its chapter.
   */
  function timeline(frames: readonly ReplayTimelineFrame[], outcomePause: number): ReplayTimeline {
    const durations = frames.map((frame) => {
      if (frame.skipped === true) return 0;
      return frame.moment === 'gesture' && frame.gesture !== undefined ? estimatedDuration({ ...frame.gesture, url: frame.url }) : outcomePause;
    });
    const starts: number[] = [];
    let total = 0;
    for (const duration of durations) {
      starts.push(total);
      total += duration;
    }
    const chapters: ReplayChapter[] = [];
    frames.forEach((frame, index) => {
      const end = starts[index]! + durations[index]!;
      const last = chapters.at(-1);
      if (last !== undefined && last.step === frame.step) chapters[chapters.length - 1] = { ...last, end };
      else chapters.push({ step: frame.step, start: starts[index]!, end });
    });
    return { starts, durations, total, chapters };
  }

  /**
   * What the previous `Then`s verified that still holds on this frame: the marks of the outcome frames
   * right before it, on the same page, with no gesture in between — they all read the same screen. A
   * gesture or a new page may change what was verified, so the marks stop there. Only marks with a
   * captured box are carried: in another frame, a node id means nothing.
   */
  function carriedMarks(frames: readonly ReplayMarkedFrame[], index: number): ReplayMark[] {
    const current = frames[index];
    if (current === undefined || current.moment !== 'outcome') return [];
    const carried: ReplayMark[] = [];
    for (let earlier = index - 1; earlier >= 0; earlier -= 1) {
      const frame = frames[earlier]!;
      if (frame.moment !== 'outcome' || frame.url !== current.url) break;
      for (const mark of frame.highlights ?? []) {
        if (drawn(mark.box)) carried.push({ box: mark.box, matched: mark.matched !== false, ...(frame.step !== undefined ? { step: frame.step } : {}) });
      }
    }
    return carried;
  }

  // ARIA roles as a reader of the scenario calls them.
  const ROLE_KEYS: Readonly<Record<string, MessageKey>> = {
    button: 'target.role.button',
    link: 'target.role.link',
    textbox: 'target.role.textbox',
    searchbox: 'target.role.searchbox',
    combobox: 'target.role.combobox',
    listbox: 'target.role.listbox',
    option: 'target.role.option',
    checkbox: 'target.role.checkbox',
    radio: 'target.role.radio',
    switch: 'target.role.switch',
    tab: 'target.role.tab',
    menuitem: 'target.role.menuitem',
    heading: 'target.role.heading',
    listitem: 'target.role.listitem',
    dialog: 'target.role.dialog',
    row: 'target.role.row',
    cell: 'target.role.cell',
  };

  /** What the target is called, as the test named it: `New task`, `Title` — or nothing to call it by. */
  function targetName(locator: ReplayLocator | undefined): string | undefined {
    if (locator === undefined) return undefined;
    if (locator.kind === 'role') return locator.name;
    return locator.kind === 'css' ? undefined : locator.value;
  }

  /** The target in words: « button "New task" », « field "Title" », « text "Card" ». */
  function describeTarget(locator: ReplayLocator | undefined, translate: Translate<MessageKey>): string | undefined {
    if (locator === undefined) return undefined;
    const kind = targetKind(locator, translate);
    if (kind === undefined) return undefined;
    if (locator.kind === 'css') return locator.value !== undefined ? translate('target.css', { kind, selector: locator.value }) : kind;
    const name = targetName(locator);
    return name !== undefined && name !== '' ? translate('target.named', { kind, name }) : kind;
  }

  /** What sort of thing the target is — an unknown ARIA role keeps its own name. */
  function targetKind(locator: ReplayLocator, translate: Translate<MessageKey>): string | undefined {
    if (locator.kind === 'role') {
      const key = ROLE_KEYS[locator.role ?? ''];
      return key !== undefined ? translate(key) : (locator.role ?? translate('target.element'));
    }
    if (locator.kind === 'label') return translate('target.field');
    if (locator.kind === 'text') return translate('target.text');
    if (locator.kind === 'testId' || locator.kind === 'css') return translate('target.element');
    return undefined;
  }

  /** The frame nearest to a moment of the timeline — seeking lands on a frame, never mid-gesture. */
  function frameAt(line: ReplayTimeline, time: number): number {
    let nearest = 0;
    line.starts.forEach((start, index) => {
      if (Math.abs(start - time) < Math.abs(line.starts[nearest]! - time)) nearest = index;
    });
    return nearest;
  }

  return { signInTold: SIGN_IN_TOLD, beats, aimAt, cursorAt, center, totalDuration, moveDuration, outOfView, checkToReveal, loadsNewPage, scrolledNodes, addressEdit, displayedAddress, timeline, frameAt, carriedMarks, targetName, describeTarget };
}
