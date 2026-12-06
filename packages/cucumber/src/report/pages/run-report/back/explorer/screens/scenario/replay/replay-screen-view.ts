import type { MessageKey } from '../../../../../../../../i18n';
import { listed, type CatalogText, type ViewText } from '../../../../../../../../support/view-text';
import { capitalizeFirst } from '../../../../../../../../support/text/capitalize-first';
import type { BoxSample } from '../box/box-stage';
import { keywordOfRole, writtenKeywordsOf, type WrittenStep } from '../../../../../../../../model/written-keywords';
import { passedInReplay, signedInBefore } from '../../../../../../../../model/judgements/project/run/sign-in-frames';

export interface ReplayFrameReading {
  readonly step: number;
  readonly moment: string;
  readonly signingIn?: string;
  readonly failed?: boolean;
}

export interface ReplayStep {
  readonly keyword: string;
  readonly role?: string;
  readonly text: string;
  readonly frames: number;
  /** What the page pushed, seen on the last gesture before this Then: opening the step shows that gesture. */
  readonly sent?: { readonly frame: number; readonly messages: readonly { readonly message: string; readonly channel: string }[] };
  readonly offScreen: boolean;
  readonly clickable: boolean;
  /** The frames of its gestures, when it has more than one: it unfolds into them. */
  readonly gestures: readonly number[];
}

/**
 * A Then with no frame read nothing on screen (an API, a bus): it is no stop of the replay. What the page sent left with
 * the gesture before the Then: that gesture is where it is seen. A frame the replay passes is no step's.
 */
export function replayStepsOf(
  scenario: Pick<ReplayScenarioReading, 'line' | 'gherkin'>,
  frames: readonly ReplayFrameReading[],
  observed: readonly BoxSample[],
): {
  readonly steps: readonly ReplayStep[];
  readonly sendsAtFrame: Readonly<Record<number, readonly { readonly message: string; readonly channel: string }[]>>;
} {
  const sendsAtFrame: Record<number, { readonly message: string; readonly channel: string }[]> = {};
  const keywords = writtenKeywordsOf(scenario.gherkin ?? [], scenario.line);
  const shownFrames = frames.map((frame, frameIndex) => ({ frame, frameIndex })).filter(({ frame }) => !passedInReplay(frame));
  const steps = (scenario.gherkin ?? []).map((step, index): ReplayStep => {
    const count = shownFrames.filter(({ frame }) => frame.step === index).length;
    const sent =
      !count && step.role === 'outcome'
        ? (step.systems ?? [])
            .filter((system) => system.family === 'push')
            .flatMap((system) =>
              [
                ...new Set(observed.filter((sample) => sample.system.startsWith(`${system.key}:`)).map((sample) => sample.system.slice(system.key.length + 1))),
              ].map((message) => ({
                message,
                channel: system.key,
              })),
            )
        : [];
    const sendingFrame = sent.length
      ? shownFrames.reduce((found, { frame, frameIndex }) => (frame.step < index && frame.moment === 'gesture' ? frameIndex : found), -1)
      : -1;
    if (sendingFrame >= 0) sendsAtFrame[sendingFrame] = [...(sendsAtFrame[sendingFrame] ?? []), ...sent];
    const gestures = shownFrames.filter(({ frame }) => frame.step === index && frame.moment === 'gesture');
    return {
      keyword: keywords[index] ?? '*',
      ...(step.role ? { role: step.role } : {}),
      text: step.text,
      frames: count,
      ...(sendingFrame >= 0 ? { sent: { frame: sendingFrame, messages: sent } } : {}),
      offScreen: sendingFrame < 0 && !count && step.role === 'outcome',
      clickable: sendingFrame >= 0 || count > 0,
      gestures: gestures.length > 1 ? gestures.map(({ frameIndex }) => frameIndex) : [],
    };
  });
  return { steps, sendsAtFrame };
}

export function replayPosterOf(scenario: { readonly feature?: string; readonly label?: string; readonly scenario?: string }): {
  readonly feature: string;
  readonly title: string;
} {
  return {
    feature:
      (scenario.feature || '')
        .split('/')
        .pop()
        ?.replace(/\.feature$/, '') ?? '',
    title: scenario.label || scenario.scenario || '',
  };
}

export interface ReplayLocatorReading {
  readonly kind: string;
  readonly role?: string;
  readonly name?: string;
  readonly value?: string;
}

export interface ReplayGestureReading {
  readonly verb: string;
  readonly value?: string;
  readonly channel?: string;
  readonly target?: { readonly nodeId?: number; readonly box?: unknown };
  readonly targetLocator?: ReplayLocatorReading;
  readonly destinationLocator?: ReplayLocatorReading;
}

export interface ReplayScreenFrameReading {
  readonly step: number;
  readonly moment: string;
  readonly url: string;
  readonly failed?: boolean;
  readonly gesture?: ReplayGestureReading;
  readonly signingIn?: string;
}

export interface ReplayReading {
  readonly frames: readonly ReplayScreenFrameReading[];
  readonly missing: readonly string[];
}

export interface ReplayScenarioReading {
  readonly feature?: string;
  readonly label?: string;
  readonly scenario?: string;
  readonly line?: number;
  readonly gherkin?: readonly (WrittenStep & { readonly systems?: readonly { readonly key: string; readonly family?: string }[] })[];
}

/** The labels the screen cannot import: the animator's and the front facet's, bound to the reader's language by the page. */
export interface ReplayScreenLabels {
  readonly targetSaid: (locator: ReplayLocatorReading | undefined) => string | undefined;
  readonly targetName: (locator: ReplayLocatorReading | undefined) => string | undefined;
  readonly displayedAddress: (url: string) => string;
  readonly gestureMeaning: (locator: ReplayLocatorReading | undefined) => { readonly verb: string; readonly target: string } | undefined;
}

export interface ReplayStepScreen {
  readonly keyword: string;
  readonly role: string | null;
  readonly text: string;
  readonly count: number | null;
  readonly mark: { readonly label: CatalogText; readonly hint: CatalogText } | null;
  readonly frame: number | null;
  readonly gestures: readonly { readonly frame: number; readonly caption: ViewText }[];
  readonly assertion: string | null;
}

export interface ReplayFrameScreen {
  readonly now: { readonly keyword: string; readonly text: string } | null;
  readonly caption: ViewText;
  readonly address: string;
  readonly position: string;
  readonly ended: boolean;
  readonly playTitle: CatalogText;
  readonly target: ViewText | null;
  /** A frame of a sign-in: the player passes it. */
  readonly skipped?: true;
  /**
   * The first frame after a sign-in. Who signed in is told when a frame was shown before. An act that starts by typing
   * an address starts from a new tab, since the page the sign-in left was never seen arriving; one that first clicks
   * acts on that page.
   */
  readonly afterSignIn?: { readonly told: CatalogText | null; readonly newTab: boolean };
}

export interface ReplayPlayerScreen {
  readonly kind: 'player';
  readonly legend: { readonly real: CatalogText; readonly checked: CatalogText; readonly illustrative: CatalogText };
  readonly missing: { readonly summary: CatalogText; readonly urls: readonly string[] } | null;
  readonly steps: readonly ReplayStepScreen[];
  readonly poster: { readonly label: CatalogText; readonly feature: string; readonly title: string };
  readonly controls: {
    readonly play: CatalogText;
    readonly pause: CatalogText;
    readonly previous: CatalogText;
    readonly previousHint: CatalogText;
    readonly next: CatalogText;
    readonly nextHint: CatalogText;
    readonly drop: CatalogText;
  };
  readonly frames: readonly ReplayFrameScreen[];
}

export interface ReplayNoneScreen {
  readonly kind: 'none';
  readonly text: CatalogText;
  readonly seeBox: CatalogText;
}

export type ReplayScreen = ReplayNoneScreen | ReplayPlayerScreen;

export interface ReplayPlacedMark {
  readonly matched: boolean;
  readonly carried: boolean;
  readonly step?: number;
  readonly unseen?: boolean;
}

export interface ReplayMarkScreen {
  readonly word: CatalogText | null;
  readonly title: CatalogText | null;
}

const REPLAY_CONTROLS: ReplayPlayerScreen['controls'] = {
  play: { key: 'replay.play' },
  pause: { key: 'replay.pause' },
  previous: { key: 'replay.previousImage' },
  previousHint: { key: 'replay.previousImageHint' },
  next: { key: 'replay.nextGesture' },
  nextHint: { key: 'replay.nextGestureHint' },
  drop: { key: 'replay.drop' },
};

const REPLAY_VERBS: readonly string[] = ['click', 'fill', 'select', 'check', 'uncheck', 'hover', 'focus', 'clear', 'press', 'dragTo', 'navigate'];

export function replayScreenOf(
  scenario: ReplayScenarioReading,
  replay: ReplayReading | null,
  observed: readonly { readonly system: string }[],
  labels: ReplayScreenLabels,
): ReplayScreen {
  if (replay === null) return { kind: 'none', text: { key: 'view.noReplay' }, seeBox: { key: 'view.seeBox' } };
  const verbSaid = (verb: string): ViewText => (REPLAY_VERBS.includes(verb) ? ({ key: `replay.verb.${verb}` } as CatalogText) : verb);
  const gesturePartsOf = (frame: ReplayScreenFrameReading): ViewText[] => {
    const gesture = frame.gesture;
    if (frame.signingIn !== undefined && frame.failed) return [{ key: 'replay.failsWhileSigningIn', params: { actor: frame.signingIn } }];
    if (frame.moment !== 'gesture' || gesture === undefined) return [{ key: frame.failed ? 'replay.failsHere' : 'replay.checkedOnScreen' }];
    const meaning = labels.gestureMeaning(gesture.targetLocator);
    if (meaning !== undefined) return [meaning.verb, meaning.target];
    const verb: ViewText =
      gesture.verb === 'receive'
        ? gesture.channel
          ? { key: 'replay.messageReceived', params: { channel: gesture.channel } }
          : { key: 'replay.eventReceived' }
        : verbSaid(gesture.verb);
    const value = gesture.verb === 'navigate' ? labels.displayedAddress(gesture.value || '') : gesture.value;
    const target = labels.targetSaid(gesture.targetLocator);
    const destination = labels.targetSaid(gesture.destinationLocator);
    return [
      verb,
      ...(target ? [target] : []),
      ...(value !== undefined ? [{ key: 'replay.value', params: { value } } as CatalogText] : []),
      ...(destination ? [{ key: 'replay.towards', params: { destination } } as CatalogText] : []),
    ];
  };
  const gherkin = scenario.gherkin ?? [];
  const { steps, sendsAtFrame } = replayStepsOf(scenario, replay.frames, observed as never);
  const frames = replay.frames;
  const ranks = rankedShownFrames(frames);
  const last = ranks.rank.lastIndexOf(ranks.shown);
  const poster = replayPosterOf(scenario);
  return {
    kind: 'player',
    legend: { real: { key: 'replay.legend.real' }, checked: { key: 'replay.legend.checked' }, illustrative: { key: 'replay.legend.illustrative' } },
    missing: replay.missing.length ? { summary: { key: 'replay.missing', params: { count: replay.missing.length } }, urls: replay.missing } : null,
    steps: steps.map((step, index) => ({
      keyword: step.keyword,
      role: step.role ?? null,
      text: step.text,
      count: step.frames ? step.frames : null,
      mark: step.frames
        ? null
        : step.sent
          ? { label: { key: 'replay.sentByPage' }, hint: { key: 'replay.sentByPageHint' } }
          : step.offScreen
            ? { label: { key: 'replay.offScreen' }, hint: { key: 'replay.offScreenHint' } }
            : null,
      frame: step.sent ? step.sent.frame : step.clickable ? frames.findIndex((frame) => frame.step === index && !passedInReplay(frame)) : null,
      gestures: step.gestures.map((frame) => ({ frame, caption: listed(gesturePartsOf(frames[frame]!), 'dots') })),
      assertion: step.frames ? `${keywordOfRole(step.role)} ${step.text}` : null,
    })),
    poster: { label: { key: 'replay.playScenario' }, feature: poster.feature, title: capitalizeFirst(poster.title) },
    controls: REPLAY_CONTROLS,
    frames: frames.map((frame, index) => {
      const step = gherkin[frame.step];
      const sends = (sendsAtFrame[index] ?? []).map(({ message, channel }): CatalogText => ({
        key: 'replay.sends',
        params: { message: { key: 'replay.value', params: { value: message } }, channel },
      }));
      const located = frame.signingIn === undefined && frame.gesture?.target !== undefined && (frame.gesture.target.nodeId !== undefined || frame.gesture.target.box !== undefined);
      const name = located ? labels.targetName(frame.gesture!.targetLocator) : undefined;
      const afterSignIn = afterSignInOf(frames, index, ranks.rank[index]);
      return {
        now: step ? { keyword: keywordOfRole(step.role), text: step.text } : null,
        caption: listed([...gesturePartsOf(frame), ...sends], 'dots'),
        address: afterSignIn?.newTab ? '' : labels.displayedAddress(frame.url),
        position: ranks.rank[index] === undefined ? '' : `${ranks.rank[index]} / ${ranks.shown}`,
        ended: index === last,
        playTitle: { key: index === last ? 'replay.replayHint' : 'replay.playPauseHint' },
        target: located ? listed([verbSaid(frame.gesture!.verb), ...(name ? [name] : [])], 'dots') : null,
        ...(passedInReplay(frame) ? { skipped: true as const } : {}),
        ...(afterSignIn ? { afterSignIn } : {}),
      };
    }),
  };
}

function afterSignInOf(frames: readonly ReplayScreenFrameReading[], index: number, rank: number | undefined): ReplayFrameScreen['afterSignIn'] {
  const actor = signedInBefore(frames, index);
  if (actor === undefined) return undefined;
  const told: CatalogText | null = rank === 1 ? null : { key: 'replay.signsIn', params: { actor } };
  const newTab = frames[index]!.gesture?.verb === 'navigate';
  return told === null && !newTab ? undefined : { told, newTab };
}

function rankedShownFrames(frames: readonly ReplayScreenFrameReading[]): { readonly rank: readonly (number | undefined)[]; readonly shown: number } {
  let shown = 0;
  const rank = frames.map((frame) => (passedInReplay(frame) ? undefined : ++shown));
  return { rank, shown };
}

export function replayMarksScreenOf(marks: readonly ReplayPlacedMark[], scenario: ReplayScenarioReading): readonly ReplayMarkScreen[] {
  const worded = new Set<MessageKey>();
  return marks.map((mark) => {
    const key: MessageKey = mark.unseen === true ? (mark.matched ? 'replay.checkedUnseen' : 'replay.zoneReadUnseen') : mark.matched ? 'replay.checked' : 'replay.zoneRead';
    // A mark on an ancestor would read as that ancestor checked: each one says it stands in for an element unseen.
    const word: CatalogText | null = !mark.carried && (mark.unseen === true || !worded.has(key)) ? { key } : null;
    if (word !== null) worded.add(key);
    const step = mark.step !== undefined ? scenario.gherkin?.[mark.step] : undefined;
    const keyword = keywordOfRole(step?.role);
    return { word, title: step ? { key: mark.matched ? 'replay.checkedBy' : 'replay.zoneReadBy', params: { assertion: `${keyword} ${step.text}` } } : null };
  });
}
