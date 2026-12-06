import type { ReplayPlayerScreen } from './replay-screen-view';
import type { ViewText } from '../../../../../../../../support/view-text';
import { shownAt } from '../../../../../../../ui/text/html-text';
import { createReplayAnimator } from './replay-animation';
import { cursorRestOf } from './cursor-rest';
import { showInterlude } from './replay-interlude';
import {
  ReplayStage,
  wait,
  type ReplayCarriedMark,
  type ReplaySession,
  type ReplayStageFrame,
  type ReplayStageNeeds,
  type ReplayStageParts,
} from './replay-stage';
import { escapeHtml } from '../../../../../../../../support/html-escape';

/** How long an outcome's frame stays on screen when the replay plays. */
export const OUTCOME_PAUSE = 1400;
// Space plays or pauses, the arrows step through frames, while the player is on screen and none of the report's own
// fields has the keyboard. The captured page listens too: a replayed field takes the focus.
const KEYS: Readonly<Record<string, string>> = { ' ': 'rpPlay', ArrowRight: 'rpNext', ArrowLeft: 'rpPrev' };

/** A frame as the playback reads it: the stage's, with what marks it carries forward. */
export type ReplayPlaybackFrame = ReplayStageFrame & { readonly marks?: unknown; readonly skipped?: boolean };

export function timedFramesOf(frames: readonly ReplayPlaybackFrame[], screen: ReplayPlayerScreen): readonly ReplayPlaybackFrame[] {
  return frames.map((frame, index) => {
    const view = screen.frames[index];
    if (view?.skipped) return { ...frame, skipped: true };
    return view?.afterSignIn?.newTab ? stagedAfterSignIn(frame) : frame;
  });
}

// The page a sign-in left was never seen arriving: the act after it starts from a new tab, its address still to type.
function stagedAfterSignIn(frame: ReplayPlaybackFrame): ReplayPlaybackFrame {
  return { ...frame, url: '', snapshot: null, newTab: true };
}

/**
 * The player of a replay: the frame shown, moved to by hand or played gesture after gesture, the list of steps, the
 * progress bar and the poster following it. It drives the stage, which draws the frame.
 */
export class ReplayPlayback {
  private readonly animator = createReplayAnimator();
  private readonly line: ReturnType<ReturnType<typeof createReplayAnimator>['timeline']>;
  /** The frames as the stage draws them. */
  private readonly staged: readonly ReplayPlaybackFrame[];
  private readonly session: ReplaySession = { run: 0, playing: false, animating: false, cursor: null, cursorRest: null, shown: null, frameShown: null };
  private readonly stage: ReplayStage;
  private readonly openedSteps = new Set<number>();
  private readonly resize: ResizeObserver;
  private current = 0;
  // Stopped meanwhile, the player shows at once the frame it was telling who signs in before.
  private interlude: { readonly overlay: HTMLElement; readonly next: number } | null = null;
  private progressFrom: { readonly index: number; readonly at: number } | null = null;
  private disposed = false;
  private readonly say: (text: ViewText) => string;

  constructor(
    private readonly root: HTMLElement,
    private readonly frames: readonly ReplayPlaybackFrame[],
    private readonly screen: ReplayPlayerScreen,
    needs: Omit<ReplayStageNeeds, 'onKey'>,
  ) {
    this.say = needs.translate;
    this.staged = timedFramesOf(frames, screen);
    this.line = this.animator.timeline(this.staged as never, OUTCOME_PAUSE);
    this.stage = new ReplayStage(this.partsOf(), this.session, { ...needs, onKey: this.onKey });
    this.bindControls();
    document.addEventListener('keydown', this.onKey);
    this.resize = new ResizeObserver(() => this.stage.fit());
    this.resize.observe(this.element('rpWindow').parentElement!);
    requestAnimationFrame(this.followProgress);
  }

  /** The player opened on a frame: the first under its poster, another one paused. */
  start(frame: number): void {
    const first = this.stopOn(0, 1);
    const start = this.stopOn(frame < this.frames.length ? frame : 0, 1);
    this.show(start, start !== first);
    this.setPoster(start === first ? 'start' : 'paused');
  }

  /** What plays stopped, its keys and its observer released: the player leaves the page. */
  dispose(): void {
    this.stop();
    this.disposed = true;
    this.resize.disconnect();
    document.removeEventListener('keydown', this.onKey);
  }

  private element<Element extends HTMLElement = HTMLElement>(id: string): Element {
    return this.root.querySelector<Element>(`#${id}`)!;
  }

  private partsOf(): ReplayStageParts {
    return {
      window: this.element('rpWindow'),
      screen: this.element('rpScreen'),
      stage: this.element('rpStage'),
      frame: this.element('rpFrame'),
      checks: this.element('rpChecks'),
      target: this.element('rpTarget'),
      targetLabel: this.element('rpTargetLabel'),
      drop: this.element('rpDrop'),
      key: this.element('rpKey'),
      options: this.element('rpOptions'),
      cursor: this.root.querySelector<SVGElement>('#rpCursor')!,
      address: this.element('rpAddress'),
      addressText: this.element('rpAddressText'),
    };
  }

  private stop(): void {
    this.session.run++;
    this.session.playing = false;
    this.session.animating = false;
    this.stage.closeOptions();
    this.setPlaying(false);
    const interrupted = this.endInterlude();
    if (interrupted !== undefined) this.show(interrupted, true);
  }

  private endInterlude(): number | undefined {
    const interlude = this.interlude;
    this.interlude = null;
    interlude?.overlay.remove();
    return interlude?.next;
  }

  private readonly onKey = (event: KeyboardEvent): void => {
    const player = this.root.querySelector<HTMLElement>('#rpPlayer');
    if (!player || !player.offsetParent || !KEYS[event.key]) return;
    const target = event.target as Element & { ownerDocument?: Document };
    const reportField = target.ownerDocument === document && target.closest && target.closest('input,textarea,select,[contenteditable]');
    if (reportField) return;
    event.preventDefault();
    this.element(KEYS[event.key]!).click();
  };

  // The poster over the browser window: 'start' before anything played, veiled and titled, and 'paused' after a click
  // on the playing frame, just the button. None at the end: the final state is what the reader came to see.
  private setPoster(mode: 'start' | 'paused' | null): void {
    const poster = this.element('rpPoster');
    poster.hidden = mode === null;
    if (mode === null) return;
    poster.classList.toggle('rp-poster-paused', mode === 'paused');
  }

  private setPlaying(playing: boolean): void {
    const play = this.element('rpPlay');
    play.classList.toggle('rp-playing', playing);
    play.setAttribute('aria-label', this.say(playing ? this.screen.controls.pause : this.screen.controls.play));
  }

  private setProgress(time: number): void {
    this.element('rpBarFill').style.width = this.at(Math.min(time, this.line.total));
  }

  private at(time: number): string {
    return `${(this.line.total ? (time / this.line.total) * 100 : 0).toFixed(3)}%`;
  }

  // While a frame plays, the bar follows the clock from that frame's start, capped at its estimate.
  private readonly followProgress = (): void => {
    if (this.disposed || !this.root.isConnected) return;
    if (this.progressFrom && (this.session.playing || this.session.animating))
      this.setProgress(
        this.line.starts[this.progressFrom.index]! + Math.min(this.line.durations[this.progressFrom.index]!, performance.now() - this.progressFrom.at),
      );
    requestAnimationFrame(this.followProgress);
  };

  // A link to a frame the player passes (a capture taken while an actor signed in) lands on the next one it shows.
  private stopOn(index: number, towards: 1 | -1): number {
    const last = this.frames.length - 1;
    const from = Math.max(0, Math.min(last, index));
    const shown = (at: number) => !this.screen.frames[at]?.skipped;
    for (let at = from; at >= 0 && at <= last; at += towards) if (shown(at)) return at;
    for (let at = from; at >= 0 && at <= last; at -= towards) if (shown(at)) return at;
    return from;
  }

  private lastStop(): number {
    return this.screen.frames.findIndex((frame) => frame.ended);
  }

  // Played, the cursor stays where the gestures took it; reached by hand, it shows only where it is known to point.
  private show(index: number, byHand = true, towards: 1 | -1 = 1): void {
    this.current = this.stopOn(index, towards);
    const frame = this.staged[this.current]!;
    this.session.cursorRest = byHand ? cursorRestOf(frame) : null;
    const view = this.screen.frames[this.current]!;
    const path = `frames.${this.current}`;
    this.session.frameShown = { view, path };
    this.stage.show(frame, this.animator.carriedMarks(this.frames as never, this.current) as readonly ReplayCarriedMark[]);
    placed(this.element('rpPos'), `${path}.position`).textContent = view.position;
    placed(this.element('rpCap'), `${path}.caption`).innerHTML = escapeHtml(this.say(view.caption));
    placed(this.element('rpNowStep'), `${path}.now.text`).innerHTML = view.now
      ? `<span class="rp-now-kw"${shownAt(`${path}.now.keyword`)}>${view.now.keyword}</span>${escapeHtml(view.now.text)}`
      : '';
    this.progressFrom = null;
    this.setProgress(this.current === this.lastStop() ? this.line.total : this.line.starts[this.current]!);
    // Moving to a frame, by playing or by hand, puts the poster away: that frame is what is looked at.
    this.setPoster(null);
    this.root.querySelectorAll<HTMLElement>('.rp-step').forEach((step) => step.classList.toggle('on', Number(step.dataset['step']) === frame.step));
    // A step opens on its gestures once reached and stays open: folding it as the next step starts would pull the rest
    // of the list up under the reader's eye. Opening only pushes what lies below.
    this.openedSteps.add(frame.step);
    this.root.querySelectorAll<HTMLElement>('.rp-gestures').forEach((list) => {
      list.hidden = !this.openedSteps.has(Number(list.dataset['step']));
    });
    this.root.querySelectorAll<HTMLElement>('.rp-gesture').forEach((line) => line.classList.toggle('on', Number(line.dataset['frame']) === this.current));
    const play = this.element('rpPlay');
    play.classList.toggle('rp-ended', view.ended);
    play.setAttribute('title', this.say(view.playTitle));
    play.dataset['shownTitle'] = `${path}.playTitle`;
  }

  // Moving on from a gesture frame first plays the gesture on it, then shows what it produced.
  private async advance(): Promise<boolean> {
    // A new page first glides to where it was captured: the gesture aims, the Then shows, from there.
    if (this.session.shown) await this.session.shown.settling;
    const frame = this.staged[this.current]!;
    this.progressFrom = { index: this.current, at: performance.now() };
    if (frame.moment === 'gesture' && frame.gesture) {
      if (!(await this.stage.animateGesture(frame))) return false;
    } else {
      const run = this.session.run;
      await wait(OUTCOME_PAUSE);
      if (run !== this.session.run) return false;
    }
    return this.current >= this.lastStop() || this.moveOn(false);
  }

  private async moveOn(byHand: boolean): Promise<boolean> {
    const next = this.stopOn(this.current + 1, 1);
    if (next === this.current) return true;
    const told = this.screen.frames[next]!.afterSignIn?.told;
    if (told) {
      const run = this.session.run;
      this.interlude = { overlay: showInterlude(this.element('rpScreen'), this.say(told)), next };
      this.session.animating = true;
      await wait(this.animator.signInTold);
      if (run !== this.session.run) return false;
      this.endInterlude();
      this.session.animating = false;
    }
    this.show(next, byHand);
    return true;
  }

  private async play(): Promise<void> {
    if (this.session.playing) {
      this.stop();
      this.stage.fit();
      return;
    }
    this.stop();
    // Replaying from the start starts from a folded list, as the first reading did.
    if (this.current === this.lastStop()) {
      this.session.cursor = null;
      this.openedSteps.clear();
      this.show(0, false);
    }
    // Put away at once: the first frame plays its gesture before the next frame shows.
    this.setPoster(null);
    this.session.playing = true;
    const run = this.session.run;
    this.setPlaying(true);
    this.stage.fit();
    while (this.session.playing && run === this.session.run && this.current < this.lastStop()) {
      if (!(await this.advance())) break;
    }
    if (run === this.session.run) this.stop();
    this.stage.fit();
  }

  private bindControls(): void {
    this.element('rpPrev').addEventListener('click', () => {
      this.stop();
      this.show(this.current - 1, true, -1);
    });
    this.element('rpNext').addEventListener('click', () => {
      // A second press skips the gesture in flight: where it would have stopped is not known, the next frame is reached
      // as by hand.
      if (this.session.animating) {
        const telling = this.interlude !== null;
        this.stop();
        if (!telling) this.show(this.current + 1);
        return;
      }
      this.stop();
      this.setPoster(null);
      if (this.frames[this.current]!.moment === 'gesture') void this.advance();
      // Stepping on from a Then to a Then moves no mouse: the cursor stays as it was, shown or not.
      else void this.moveOn(this.frames[this.stopOn(this.current + 1, 1)]?.moment === 'gesture');
    });
    this.element('rpPlay').addEventListener('click', () => void this.play());
    this.element('rpPoster').addEventListener('click', () => this.element('rpPlay').click());
    // A click on the frame pauses what plays, as on a video, and resumes what is paused.
    this.element('rpStage').addEventListener('click', () => {
      const playing = this.session.playing || this.session.animating;
      this.element('rpPlay').click();
      if (playing) this.setPoster('paused');
    });
    // Hovering a mark points at the step whose Then verified it.
    const hintStep = (event: Event, on: boolean) => {
      const mark = (event.target as Element).closest && (event.target as Element).closest<HTMLElement>('.rp-check[data-step]');
      if (!mark) return;
      const step = this.root.querySelector(`.rp-step[data-step="${mark.dataset['step']}"]`);
      if (step) step.classList.toggle('rp-step-hint', on);
    };
    this.element('rpChecks').addEventListener('mouseover', (event) => hintStep(event, true));
    this.element('rpChecks').addEventListener('mouseout', (event) => hintStep(event, false));
    this.root.querySelectorAll<HTMLElement>('.rp-gesture').forEach((line) =>
      line.addEventListener('click', () => {
        this.stop();
        this.show(Number(line.dataset['frame']));
      }),
    );
    this.root.querySelectorAll<HTMLButtonElement>('.rp-step:not(:disabled)').forEach((step) =>
      step.addEventListener('click', () => {
        this.stop();
        this.show(this.screen.steps[Number(step.dataset['step'])]!.frame!);
      }),
    );
    this.bindBar();
  }

  private bindBar(): void {
    const bar = this.element('rpBar');
    const tip = this.element('rpBarTip');
    const timeAt = (event: MouseEvent) => {
      const box = bar.getBoundingClientRect();
      return Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * this.line.total;
    };
    bar.addEventListener('click', (event) => {
      this.stop();
      this.show(this.animator.frameAt(this.line, timeAt(event)));
    });
    bar.addEventListener('mousemove', (event) => {
      const time = timeAt(event);
      const chapter =
        this.line.chapters.find((candidate) => time >= candidate.start && time <= candidate.end) || this.line.chapters[this.line.chapters.length - 1];
      const step = chapter && this.screen.steps[chapter.step];
      if (!step || step.assertion === null) {
        tip.hidden = true;
        return;
      }
      tip.textContent = step.assertion;
      tip.dataset['shown'] = `steps.${chapter!.step}.assertion`;
      tip.hidden = false;
      const box = bar.getBoundingClientRect();
      const half = tip.offsetWidth / 2;
      const x = Math.max(half, Math.min(box.width - half, event.clientX - box.left));
      tip.style.left = `${box.left + x - half}px`;
      // Above only when the screen ends right below the player.
      const below = box.bottom + 8;
      tip.style.top = `${below + tip.offsetHeight <= window.innerHeight ? below : box.top - 8 - tip.offsetHeight}px`;
    });
    bar.addEventListener('mouseleave', () => {
      tip.hidden = true;
    });
  }
}

function placed(element: HTMLElement, path: string): HTMLElement {
  element.dataset['shown'] = path;
  return element;
}
