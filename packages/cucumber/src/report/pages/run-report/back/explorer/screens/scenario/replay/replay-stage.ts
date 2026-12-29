import { replayMarksScreenOf, type ReplayFrameScreen, type ReplayScenarioReading } from './replay-screen-view';
import type { ViewText } from '../../../../../../../../support/view-text';
import { createReplayAnimator, type ReplayPoint, type ReplayRect } from './replay-animation';
import { rebuildFrameInto, type Mirror, type RrwebSnapshot } from './rebuild-frame';
import { drawingNodeOf, shownPlaceOf } from './shown-place';
import { restingCursor, type CursorRest } from './cursor-rest';
import { ReplayCursor } from './replay-cursor';
import { revealInFrame } from './reveal-in-frame';
import { shownAt } from '../../../../../../../ui/text/html-text';
import { NEW_TAB_PAGE } from './replay-new-tab';
import { optionAsked } from '../../../../../../../../vocabulary/option-asked';
import { escapeHtml } from '../../../../../../../../support/html-escape';

type Animator = ReturnType<typeof createReplayAnimator>;

/** Where the run met an element: its node in the rebuilt page, else the box it had at capture. */
export interface ReplayLocated {
  readonly nodeId?: number;
  readonly box?: ReplayRect;
}

export interface ReplayHighlight extends ReplayLocated {
  readonly matched?: boolean;
}

/** A frame of a replay, as the stage draws it. */
export interface ReplayStageFrame {
  readonly step: number;
  readonly moment: string;
  readonly url: string;
  readonly snapshot: unknown;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly scroll: { readonly x: number; readonly y: number };
  /** No page known before it: a new tab is drawn. */
  readonly newTab?: boolean;
  readonly highlights?: readonly ReplayHighlight[];
  readonly gesture?: {
    readonly verb: string;
    readonly value?: string;
    readonly channel?: string;
    readonly target?: ReplayLocated;
    readonly destination?: ReplayLocated;
  };
}

/** A mark an earlier Then left on this same screen. */
export interface ReplayCarriedMark {
  readonly box: ReplayRect;
  readonly matched?: boolean;
  readonly step?: number;
}

/** What the playback and the stage share: the animation in flight, whether it plays, the cursor, the frame shown. */
export interface ReplaySession {
  run: number;
  playing: boolean;
  animating: boolean;
  cursor: ReplayPoint | null;
  cursorRest: CursorRest | null;
  shown: {
    readonly frame: ReplayStageFrame;
    readonly mirror: Mirror;
    readonly iframe: HTMLIFrameElement;
    readonly carried: readonly ReplayCarriedMark[];
    readonly settling: Promise<unknown>;
  } | null;
  frameShown: { readonly view: ReplayFrameScreen; readonly path: string } | null;
}

/** The parts of the player the stage draws in. */
export interface ReplayStageParts {
  readonly window: HTMLElement;
  readonly screen: HTMLElement;
  readonly stage: HTMLElement;
  readonly frame: HTMLElement;
  readonly checks: HTMLElement & { replayFrame?: ReplayStageFrame; shownView?: unknown };
  readonly target: HTMLElement;
  readonly targetLabel: HTMLElement;
  readonly drop: HTMLElement;
  readonly key: HTMLElement;
  readonly options: HTMLElement;
  readonly cursor: SVGElement;
  readonly address: HTMLElement;
  readonly addressText: HTMLElement;
}

/** What the stage takes from the page around it: the reader's words, the rebuild, the page of a frame, its keys. */
export interface ReplayStageNeeds {
  readonly translate: (text: ViewText) => string;
  readonly translateKey: (key: string, params?: Readonly<Record<string, unknown>>) => string;
  readonly rrweb: () => RrwebSnapshot | undefined;
  readonly documentOf: (frame: ReplayStageFrame) => unknown;
  readonly snapshotOf: (frame: ReplayStageFrame) => unknown;
  readonly onKey: (event: KeyboardEvent) => void;
  readonly scenario: ReplayScenarioReading;
}

const OUTCOME_SCROLL_DURATION = 600;
const PAGE_TOP_HOLD = 500;
const PAGE_GLIDE = 900;
// As wide as the pane allows, but no taller than most of the window: the steps under or beside the player stay in view.
const MAX_HEIGHT_SHARE = 0.6;
// An event pushed to the app comes from outside it: the page stays as it was a moment, then the event is announced over
// it like the play poster, pulses as a message arriving does, and is drawn into the app.
const EVENT_PHASES = { before: 2000, appear: 300, read: 1600, drawn: 900 };

export const wait = (milliseconds: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, milliseconds));

/**
 * The browser window of the replay: a frame of the run rebuilt in it, what its Then verified marked over it, and the
 * gestures played on it, cursor, keys, options and events illustrative.
 */
export class ReplayStage {
  private readonly animator: Animator = createReplayAnimator();
  private readonly cursor: ReplayCursor;
  private scrollPending = false;

  constructor(
    private readonly parts: ReplayStageParts,
    private readonly session: ReplaySession,
    private readonly needs: ReplayStageNeeds,
  ) {
    this.cursor = new ReplayCursor(parts.cursor, parts.stage, () => this.scale(), this.animator.cursorAt);
  }

  /** A frame rebuilt into the stage, the marks it carries from the Thens before it on the same screen. */
  show(frame: ReplayStageFrame, carried: readonly ReplayCarriedMark[]): void {
    const holder = this.parts.frame;
    holder.innerHTML = '';
    this.closeOptions();
    this.parts.key.hidden = true;
    const rrweb = this.needs.rrweb()!;
    const mirror = rrweb.createMirror();
    const previousUrl = this.session.shown ? this.session.shown.frame.url : undefined;
    const iframe =
      frame.snapshot === null
        ? this.blankPage(holder, frame)
        : rebuildFrameInto(holder, frame, mirror, { rrweb, documentOf: this.needs.documentOf, title: this.needs.translateKey('front.capture.iframeTitle') });
    if (frame.snapshot === null)
      try {
        iframe.contentWindow?.scrollTo(frame.scroll.x, frame.scroll.y);
      } catch {}
    try {
      iframe.contentDocument?.addEventListener('keydown', this.needs.onKey);
    } catch {}
    // What the Then read, and the dashed target, stay on their elements while the page scrolls.
    try {
      iframe.contentDocument?.addEventListener('scroll', () => this.followScroll(), { capture: true, passive: true });
    } catch {}
    const arrival =
      frame.snapshot !== null && this.animator.loadsNewPage(previousUrl, frame.url) ? this.revealPageFromTop(iframe, mirror, frame) : Promise.resolve();
    const settling = arrival.then(() => (frame.moment === 'gesture' ? this.revealTarget(iframe, mirror, frame) : this.revealChecks(iframe, mirror, frame)));
    this.session.shown = { frame, mirror, iframe, carried, settling };
    this.fit();
    // Fonts load after the rebuild and may shift the target: place it again once they settle.
    try {
      iframe.contentDocument?.fonts.ready.then(() => {
        if (this.session.shown && this.session.shown.iframe === iframe) this.fit();
      });
    } catch {}
  }

  /** The stage at the scale the pane allows, and everything drawn over it placed again. */
  fit(): void {
    const shown = this.session.shown;
    if (!shown) return;
    const { frame, mirror, iframe } = shown;
    const scale = this.scale();
    const stage = this.parts.stage;
    stage.style.width = `${frame.viewport.width * scale}px`;
    stage.style.height = `${frame.viewport.height * scale}px`;
    this.parts.window.style.width = stage.style.width;
    // `zoom`, not `transform: scale`: under a transform Chrome mirrors the edges of an app's `backdrop-filter`,
    // drawing reversed text that was never on screen.
    iframe.style.setProperty('zoom', String(scale));
    this.placeChecks(frame, mirror, scale);
    this.placeAddress(frame);
    // The dashed target is a still-frame hint; while playing, the cursor itself shows where it goes.
    const still = !this.session.playing && !this.session.animating;
    const found = still ? this.targetOf(frame, mirror) : null;
    const resting = still ? restingCursor(this.session.cursorRest, frame.gesture, found?.rect, frame.viewport) : undefined;
    if (resting !== undefined) this.session.cursor = resting;
    this.cursor.place(this.session.cursor);
    const destination = still ? this.destinationOf(frame, mirror) : null;
    this.parts.target.hidden = !found;
    this.parts.drop.hidden = !destination;
    if (found) {
      placeBox(this.parts.target, found.rect, scale);
      const label = this.parts.targetLabel;
      label.textContent = this.needs.translate(this.session.frameShown!.view.target!);
      label.dataset['shown'] = `${this.session.frameShown!.path}.target`;
    }
    if (destination) placeBox(this.parts.drop, destination.rect, scale);
  }

  /** The gesture of a frame played over it; false when the replay was stopped meanwhile. */
  async animateGesture(frame: ReplayStageFrame): Promise<boolean> {
    const gestureOf = frame.gesture!;
    const address = gestureOf.verb === 'navigate' ? this.addressTarget(frame) : null;
    if (!address && !(await this.scrollTargetIntoView(frame))) return false;
    const found = address || this.targetOf(frame, this.session.shown!.mirror);
    // A key press has no target of its own; any other gesture without one has nothing to show.
    if (!found && gestureOf.verb !== 'press' && gestureOf.verb !== 'receive') return true;
    // Only a stop bumps the run: the play loop that called us runs under the same number.
    const run = this.session.run;
    const alive = () => run === this.session.run;
    this.session.animating = true;
    this.fit();
    const node = found?.node as (HTMLElement & { value?: string; checked?: boolean; options?: HTMLOptionsCollection }) | null | undefined;
    const rect = found?.rect;
    const destination = this.destinationOf(frame, this.session.shown!.mirror);
    const carried = carriedOf(node);
    const from = this.session.cursor || { x: frame.viewport.width * 0.62, y: frame.viewport.height * 0.8 };
    const drop = destination
      ? { destination: destination.rect, carried: carried ? shownPlaceOf(carried, undefined)?.rect : undefined }
      : undefined;
    const gesture = address ? { ...gestureOf, url: frame.url } : gestureOf;
    for (const beat of this.animator.beats(gesture, from, rect, drop as never)) {
      if (!alive()) return false;
      if (beat.kind === 'move') await this.moveCursor(beat.from, beat.to, beat.duration, alive);
      else if (beat.kind === 'press') {
        this.cursor.place(this.session.cursor, true);
        this.cursor.ripple(this.session.cursor!);
        await wait(beat.duration);
        this.cursor.place(this.session.cursor, false);
      } else if (beat.kind === 'focus') {
        if (address) {
          address.node.textContent = address.kept;
          address.bar.classList.add('rp-address-focus');
        } else
          try {
            node?.focus({ preventScroll: true });
          } catch {}
        await wait(beat.duration);
      } else if (beat.kind === 'type') {
        if (address) address.node.textContent = beat.text;
        else if (node) node.value = beat.text;
        await wait(beat.duration);
      } else if (beat.kind === 'erase') {
        if (node) node.value = '';
        await wait(beat.duration);
      } else if (beat.kind === 'toggle') {
        if (node && 'checked' in node) node.checked = beat.checked;
        await wait(beat.duration);
      } else if (beat.kind === 'key') {
        this.showKey(beat.key);
        await wait(beat.duration);
      } else if (beat.kind === 'arrive') await this.showEvent(beat.event, gestureOf.channel, beat.duration);
      else if (beat.kind === 'grab') {
        this.cursor.place(this.session.cursor, true);
        this.cursor.ripple(this.session.cursor!);
        carry(carried, this.session.cursor!, this.session.cursor!);
        await wait(beat.duration);
      } else if (beat.kind === 'drag') {
        if (destination) {
          placeBox(this.parts.drop, destination.rect, this.scale());
          this.parts.drop.hidden = false;
        }
        await this.moveCursor(beat.from, beat.to, beat.duration, alive, true, (cursor) => carry(carried, beat.from, cursor));
      } else if (beat.kind === 'drop') {
        this.cursor.place(this.session.cursor, false);
        release(carried);
        this.cursor.ripple(this.session.cursor!);
        await wait(beat.duration);
      } else if (beat.kind === 'open') {
        this.openOptions(node, rect);
        await wait(beat.duration);
      } else if (beat.kind === 'pointOption') {
        const option = this.optionFor(beat.value);
        if (option) {
          const stage = this.parts.stage.getBoundingClientRect();
          const box = option.getBoundingClientRect();
          const scale = this.scale();
          const to = { x: (box.left - stage.left + box.width / 2) / scale, y: (box.top - stage.top + box.height / 2) / scale };
          await this.moveCursor(this.session.cursor!, to, beat.duration, alive);
          option.classList.add('rp-option-on');
        } else await wait(beat.duration);
      } else if (beat.kind === 'choose') {
        const option =
          node && node.options ? optionAsked(Array.from(node.options), beat.value, (candidate) => ({ value: candidate.value, label: candidate.text.trim() })) : null;
        this.closeOptions();
        if (option && !(node as HTMLSelectElement).multiple) node!.value = option.value; // several are one joined text, which `value` cannot hold
        await wait(beat.duration);
      } else await wait(beat.duration);
    }
    if (!alive()) return false;
    this.session.animating = false;
    return true;
  }

  closeOptions(): void {
    this.parts.options.hidden = true;
    this.parts.options.innerHTML = '';
  }

  private scale(): number {
    const shown = this.session.shown;
    if (!shown) return 1;
    return Math.min(
      1,
      this.parts.window.parentElement!.clientWidth / shown.frame.viewport.width,
      (window.innerHeight * MAX_HEIGHT_SHARE) / shown.frame.viewport.height,
    );
  }

  // A scenario opening on a navigation has no page yet: an empty one, as a fresh browser tab shows.
  private blankPage(holder: HTMLElement, frame: ReplayStageFrame): HTMLIFrameElement {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', '');
    iframe.title = this.needs.translateKey('replay.blankPage');
    Object.assign(iframe, { width: String(frame.viewport.width), height: String(frame.viewport.height) });
    if (frame.newTab) iframe.srcdoc = NEW_TAB_PAGE;
    holder.appendChild(iframe);
    return iframe;
  }

  // A Then reads the page without scrolling it: what it verified below the fold, the replay glides to, or the marks
  // would be drawn where nobody sees them.
  private async revealChecks(iframe: HTMLIFrameElement, mirror: Mirror, frame: ReplayStageFrame): Promise<void> {
    const placed = (frame.highlights || []).flatMap((highlight) => {
      const node = highlight.nodeId !== undefined ? (mirror.getNode(highlight.nodeId) as Element | null) : null;
      return node && shownPlaceOf(node, highlight.box) ? [{ node, captured: highlight.box }] : [];
    });
    const rectOf = ({ node, captured }: (typeof placed)[number]) => shownPlaceOf(node, captured)!.rect;
    const index = this.animator.checkToReveal(placed.map(rectOf), frame.viewport);
    if (index < 0) return;
    await this.bringOnScreen(placed[index]!.node, () => (this.session.shown?.iframe === iframe ? rectOf(placed[index]!) : undefined), frame.viewport);
  }

  // Reached by hand, a gesture's target may lie below the fold. It is brought into view within the page alone, so that
  // the report does not move under the reader's click.
  private revealTarget(iframe: HTMLIFrameElement, mirror: Mirror, frame: ReplayStageFrame): void {
    const node = this.session.cursorRest === 'onTarget' && this.session.shown?.iframe === iframe ? this.targetOf(frame, mirror)?.node : null;
    if (node && iframe.contentWindow) revealInFrame(drawingNodeOf(node), iframe.contentWindow);
  }

  // A long or throttled smooth scroll may not be over: what it brings must end on screen, for the marks or the cursor.
  private async bringOnScreen(node: Element, rectNow: () => ReplayRect | undefined, viewport: ReplayStageFrame['viewport']): Promise<void> {
    const scrolled = drawingNodeOf(node);
    scrolled.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
    await wait(OUTCOME_SCROLL_DURATION);
    const rect = rectNow();
    if (rect !== undefined && this.animator.outOfView(rect, viewport)) scrolled.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  }

  private followScroll(): void {
    if (this.scrollPending) return;
    this.scrollPending = true;
    requestAnimationFrame(() => {
      this.scrollPending = false;
      this.fit();
    });
  }

  // A new page opens at its top, as a browser shows it; then it glides to where the capture found it — the app's own
  // positioning. No cursor: nobody is known to have scrolled. Resolves once the page stands where it was captured.
  private revealPageFromTop(iframe: HTMLIFrameElement, mirror: Mirror, frame: ReplayStageFrame): Promise<void> {
    type Scrolled = { scrollTo(options: ScrollToOptions): void };
    const targets: { node: Scrolled; top: number; left: number }[] = this.animator
      .scrolledNodes(this.needs.snapshotOf(frame) as never)
      .map(({ nodeId, top, left }) => ({ node: mirror.getNode(nodeId) as unknown as Scrolled, top, left }))
      .filter((target) => target.node && (target.node as { scrollTo?: unknown }).scrollTo);
    if (frame.scroll.x || frame.scroll.y) targets.push({ node: iframe.contentWindow as unknown as Scrolled, top: frame.scroll.y, left: frame.scroll.x });
    if (targets.length === 0) return Promise.resolve();
    const current = () => this.session.shown && this.session.shown.iframe === iframe;
    targets.forEach((target) => target.node.scrollTo({ top: 0, left: 0, behavior: 'instant' }));
    return (async () => {
      await wait(PAGE_TOP_HOLD);
      if (!current()) return;
      targets.forEach((target) => target.node.scrollTo({ top: target.top, left: target.left, behavior: 'smooth' }));
      await wait(PAGE_GLIDE);
      // A smooth scroll may be cut short (a throttled tab): the page must end where it was captured.
      if (current()) targets.forEach((target) => target.node.scrollTo({ top: target.top, left: target.left, behavior: 'instant' }));
    })();
  }

  // An element of the rebuilt page, or its box at capture when the node is gone.
  private elementOf(located: ReplayLocated | undefined, mirror: Mirror): { node: Element | null; rect: ReplayRect } | null {
    if (!located) return null;
    const node = located.nodeId !== undefined ? mirror.getNode(located.nodeId) : null;
    const place = shownPlaceOf(node as Element | null, located.box);
    return place ? { node, rect: place.rect } : null;
  }

  private targetOf(frame: ReplayStageFrame, mirror: Mirror) {
    return frame.gesture ? this.elementOf(frame.gesture.target, mirror) : null;
  }

  private destinationOf(frame: ReplayStageFrame, mirror: Mirror) {
    return frame.gesture ? this.elementOf(frame.gesture.destination, mirror) : null;
  }

  // What the Then read, from the rebuilt node (or its box at capture): shown during play too, it is the evidence the
  // step is about. A retained row is marked verified; an element of a zone the step merely read is marked read, never
  // presented as the verified one.
  private placeChecks(frame: ReplayStageFrame, mirror: Mirror, scale: number): void {
    const layer = this.parts.checks;
    const own = (frame.highlights || [])
      .map((highlight) => {
        const node = highlight.nodeId !== undefined ? mirror.getNode(highlight.nodeId) : null;
        const place = shownPlaceOf(node as Element | null, highlight.box);
        return place ? { rect: place.rect, matched: highlight.matched !== false, carried: false, step: frame.step as number | undefined, unseen: place.unseen } : null;
      })
      .filter((check): check is { rect: ReplayRect; matched: boolean; carried: boolean; step: number | undefined; unseen: boolean } => check !== null);
    // What earlier Thens verified on this same screen stays marked; an element verified again is drawn once.
    const sameBox = (a: ReplayRect, b: ReplayRect) =>
      Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2 && Math.abs(a.width - b.width) < 2 && Math.abs(a.height - b.height) < 2;
    const shown = this.session.shown;
    const carried = ((shown && shown.frame === frame && shown.carried) || [])
      .filter((mark) => !own.some((check) => sameBox(check.rect, mark.box)))
      .map((mark) => ({ rect: mark.box, matched: mark.matched !== false, carried: true, step: mark.step, unseen: false }));
    const checks = [...own, ...carried];
    // A mere refit (resize, fonts loaded) moves the frames it drew: recreating them would unfold the labels.
    if (layer.replayFrame === frame && layer.children.length === checks.length) {
      checks.forEach(({ rect }, at) => placeBox(layer.children[at] as HTMLElement, rect, scale));
      return;
    }
    layer.replayFrame = frame;
    const marks = replayMarksScreenOf(
      checks.map(({ matched, carried: isCarried, step, unseen }) => ({ matched, carried: isCarried, ...(step !== undefined ? { step } : {}), ...(unseen ? { unseen } : {}) })),
      this.needs.scenario,
    );
    layer.shownView = { marks };
    layer.innerHTML = checks
      .map(({ rect, matched, carried: isCarried, step }, at) => {
        const word = marks[at]!.word ? `<em${shownAt(`marks.${at}.word`)}>&nbsp;${escapeHtml(this.needs.translate(marks[at]!.word!))}</em>` : '';
        // No room above an element at the top edge (a toast): the label goes below it.
        const below = rect.y * scale < 24 ? ' rp-label-below' : '';
        const title = marks[at]!.title ? ` title="${escapeHtml(this.needs.translate(marks[at]!.title!))}" data-shown-title="marks.${at}.title"` : '';
        return `<div class="rp-check${matched ? '' : ' rp-check-read'}${isCarried ? ' rp-check-carried' : ''}${below}"${title}${step !== undefined ? ` data-step="${step}"` : ''} style="left:${rect.x * scale}px;top:${rect.y * scale}px;width:${rect.width * scale}px;height:${rect.height * scale}px"><span>✓${word}</span></div>`;
      })
      .join('');
  }

  private moveCursor(from: ReplayPoint, to: ReplayPoint, duration: number, alive: () => boolean, pressed?: boolean, onStep?: (cursor: ReplayPoint) => void) {
    const follow = (cursor: ReplayPoint) => {
      this.session.cursor = cursor;
      onStep?.(cursor);
    };
    return this.cursor.move(from, to, duration, alive, follow, pressed);
  }

  // A native select cannot be opened by script: the list is drawn over the page, from the rebuilt select's own options,
  // illustrative like the cursor.
  private openOptions(node: (Element & { options?: HTMLOptionsCollection }) | null | undefined, rect: ReplayRect | undefined): void {
    const list = this.parts.options;
    if (!node || !node.options || !rect) return;
    const scale = this.scale();
    list.innerHTML = Array.from(node.options)
      .map(
        (option) =>
          `<div class="rp-option" data-value="${escapeHtml(option.value)}" data-label="${escapeHtml(option.text.trim())}">${escapeHtml(option.text)}</div>`,
      )
      .join('');
    Object.assign(list.style, {
      left: `${rect.x * scale}px`,
      top: `${(rect.y + rect.height) * scale + 2}px`,
      width: `${rect.width * scale}px`,
      fontSize: `${Math.max(11, 15 * scale)}px`,
    });
    list.hidden = false;
  }

  private optionFor(value: string): HTMLElement | null {
    const listed = Array.from(this.parts.options.querySelectorAll<HTMLElement>('.rp-option'));
    return optionAsked(listed, value, (option) => option.dataset) ?? null;
  }

  // The bar shows where each frame's page is; a navigation being typed keeps its text until the next frame.
  private placeAddress(frame: ReplayStageFrame): void {
    if (this.session.animating && frame.gesture && frame.gesture.verb === 'navigate') return;
    this.parts.address.classList.remove('rp-address-focus');
    const text = this.parts.addressText;
    text.textContent = this.session.frameShown!.view.address;
    text.dataset['shown'] = `${this.session.frameShown!.path}.address`;
    this.parts.address.hidden = false;
  }

  // Where the user clicks to complete the address: right after the part that stays, in frame coordinates.
  private addressTarget(frame: ReplayStageFrame) {
    const text = this.parts.addressText;
    this.placeAddress(frame);
    const edit = this.animator.addressEdit(frame.url, frame.gesture!.value || '');
    const shown = text.textContent;
    text.textContent = edit.kept;
    const box = text.getBoundingClientRect();
    const origin = this.parts.stage.getBoundingClientRect();
    const scale = this.scale();
    text.textContent = shown;
    const rect = { x: (box.right - origin.left) / scale, y: (box.top - origin.top) / scale, width: 2 / scale, height: box.height / scale };
    return { node: text, rect, kept: edit.kept, bar: this.parts.address };
  }

  private async showEvent(name: string, channel: string | undefined, duration: number): Promise<void> {
    const stage = this.parts.screen;
    const { before, appear, read, drawn } = EVENT_PHASES;
    const pulsing = Math.max(0, duration - before - appear - read - drawn);
    await wait(before);
    const overlay = document.createElement('div');
    overlay.className = 'rp-event';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.innerHTML =
      '<span class="rp-event-icon"><svg viewBox="0 0 24 24"><rect x="3" y="5.5" width="18" height="13" rx="2.2"/><path d="M3.8 7l8.2 6.2L20.2 7"/></svg></span><span class="rp-event-kind"></span><span class="rp-event-name"></span>';
    overlay.querySelector('.rp-event-kind')!.textContent = channel
      ? this.needs.translateKey('replay.messageKind', { channel })
      : this.needs.translateKey('replay.eventKind');
    overlay.querySelector('.rp-event-name')!.textContent = name;
    stage.append(overlay);
    const icon = overlay.querySelector('.rp-event-icon')!;
    const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    overlay.animate([{ opacity: 0 }, { opacity: 1 }], { duration: appear, fill: 'forwards' });
    await wait(appear + read);
    if (!still)
      icon.animate(
        [
          { transform: 'scale(1)' },
          { transform: 'scale(1.15)', offset: 0.18 },
          { transform: 'scale(1)', offset: 0.36 },
          { transform: 'scale(1.15)', offset: 0.54 },
          { transform: 'scale(1)', offset: 0.72 },
          { transform: 'scale(1)' },
        ],
        { duration: pulsing, easing: 'ease-in-out' },
      );
    await wait(pulsing);
    overlay.animate([{ background: 'rgba(16,19,23,.55)' }, { background: 'rgba(16,19,23,0)' }], { duration: drawn, fill: 'forwards', easing: 'ease-in' });
    overlay
      .querySelectorAll('.rp-event-kind, .rp-event-name')
      .forEach((text) => text.animate([{ opacity: 1 }, { opacity: 0 }], { duration: drawn * 0.5, fill: 'forwards' }));
    if (!still)
      icon.animate(
        [
          { transform: 'scale(1)', opacity: 1 },
          { transform: 'scale(0)', opacity: 0.4 },
        ],
        { duration: drawn, fill: 'forwards', easing: 'cubic-bezier(.55,0,.8,.3)' },
      );
    await wait(drawn);
    overlay.remove();
  }

  private showKey(key: string): void {
    this.parts.key.textContent = `⌨ ${key}`;
    this.parts.key.hidden = false;
  }

  // The tool brought an element out of view to the screen before acting on it: the replay does too. False when the
  // replay was stopped meanwhile.
  private async scrollTargetIntoView(frame: ReplayStageFrame): Promise<boolean> {
    const target = this.targetOf(frame, this.session.shown!.mirror);
    if (!target || !target.node || !target.node.scrollIntoView || !this.animator.outOfView(target.rect, frame.viewport)) return true;
    const run = this.session.run;
    await this.bringOnScreen(target.node as Element, () => this.targetOf(frame, this.session.shown!.mirror)?.rect, frame.viewport);
    return run === this.session.run;
  }
}

function placeBox(box: HTMLElement, rect: ReplayRect, scale: number): void {
  Object.assign(box.style, { left: `${rect.x * scale}px`, top: `${rect.y * scale}px`, width: `${rect.width * scale}px`, height: `${rect.height * scale}px` });
}

// A drag handle moves its item: the eye follows the row, not the grip. Illustrative, like the cursor.
function carriedOf(node: Element | null | undefined): HTMLElement | null {
  return ((node && node.closest && node.closest('li,[role="listitem"],tr')) || node || null) as HTMLElement | null;
}

// The real element follows the cursor inside the rebuilt page: the next frame rebuilds it anyway.
function carry(node: HTMLElement | null, grabbedAt: ReplayPoint, cursor: ReplayPoint): void {
  if (!node || !node.style) return;
  Object.assign(node.style, {
    transform: `translate(${cursor.x - grabbedAt.x}px, ${cursor.y - grabbedAt.y}px) rotate(1.5deg)`,
    transition: 'none',
    position: node.style.position || 'relative',
    zIndex: '2147483000',
    boxShadow: '0 12px 28px rgba(0,0,0,.28)',
    opacity: '.92',
  });
}

function release(node: HTMLElement | null): void {
  if (node && node.style) Object.assign(node.style, { transform: node.style.transform.replace(/ rotate\([^)]*\)/, ''), boxShadow: 'none', opacity: '1' });
}
