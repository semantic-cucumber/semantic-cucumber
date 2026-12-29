

import type { Adapters } from '@semantic-cucumber/system/adapters';
import { captureSourceOf, CONCEALED_VALUE, installSource, MARK_ACTS_ON_SOURCE, MARK_DESTINATION_SOURCE, markSource } from './page-agent';
import type { PageScripting } from './page-scripting';

/** What the page agent returns. */
interface PageCapture {
  readonly url: string;
  readonly viewport: Adapters.DomKeyframe['viewport'];
  readonly scroll: Adapters.DomKeyframe['scroll'];
  readonly snapshot: unknown;
  readonly target?: Adapters.ReplayTarget;
  /** The field the gesture types into is a password field: the page shows dots, and so does the replay. */
  readonly concealsValue?: boolean;
  readonly destination?: Adapters.ReplayTarget;
  readonly highlights?: readonly Adapters.ReplayHighlight[];
  readonly interactives?: readonly Adapters.ReplayInteractive[];
  readonly screen?: Adapters.ReplayScreenFacts;
}

/** A gesture about to happen, as the tool knows it: its elements are the tool's own handles. */
export interface GestureAbout<Element> {
  readonly verb: Adapters.ReplayVerb;
  /** Absent for a key press, which acts on whatever has the focus. */
  readonly element?: Element;
  readonly value?: string;
  /** Where a drag drops. */
  readonly destination?: Element;
  /**
   * The element a click acts on when it lands elsewhere: the radio whose label or star is clicked. The replay frames
   * the element clicked, and the inventory counts the one acted on.
   */
  readonly actsOn?: Element;
  /** How the test designated them: carried as data, for the replay to name them. */
  readonly targetLocator?: Adapters.SerializedLocator;
  readonly destinationLocator?: Adapters.SerializedLocator;
  /** For an event received: how it reached the page. */
  readonly channel?: string;
}

/**
 * Takes DOM keyframes through any tool that can script the page. Capturing is a bonus, never part
 * of the test: any failure yields no keyframe rather than an error.
 */
export class KeyframeCapturer<Element> {
  private containers: readonly string[] = [];
  private targets: readonly string[] = [];
  private scopes: readonly string[] = [];

  constructor(
    private readonly scripting: PageScripting<Element>,
    private readonly rrwebBundle: () => string,
  ) {}

  noteContainers(selectors: readonly string[]): void {
    this.containers = selectors;
  }

  noteTargets(selectors: readonly string[]): void {
    this.targets = selectors;
  }

  noteScopes(selectors: readonly string[]): void {
    this.scopes = selectors;
  }

  async beforeGesture(gesture: GestureAbout<Element>): Promise<Adapters.DomKeyframe | undefined> {
    if (gesture.destination !== undefined) await this.markDestination(gesture.destination);
    if (gesture.actsOn !== undefined) await this.markActsOn(gesture.actsOn);
    const capture = await this.capture(gesture.element, gesture.verb === 'press');
    if (capture === undefined) return undefined;
    return {
      moment: 'gesture',
      gesture: {
        verb: gesture.verb,
        ...(gesture.value !== undefined ? { value: capture.concealsValue === true ? CONCEALED_VALUE : gesture.value } : {}),
        target: capture.target ?? {},
        ...(capture.destination !== undefined ? { destination: capture.destination } : {}),
        ...readableLocator('targetLocator', gesture.targetLocator),
        ...readableLocator('destinationLocator', gesture.destinationLocator),
        ...(gesture.channel !== undefined ? { channel: gesture.channel } : {}),
      },
      ...frameOf(capture),
    };
  }

  async outcome(highlights: readonly Adapters.OutcomeHighlight[] = []): Promise<Adapters.DomKeyframe | undefined> {
    await this.mark(highlights);
    const capture = await this.capture();
    if (capture === undefined) return undefined;
    return {
      moment: 'outcome',
      ...frameOf(capture),
      ...(capture.highlights !== undefined && capture.highlights.length > 0 ? { highlights: capture.highlights } : {}),
    };
  }

  // Marking is best effort: an element that cannot be resolved is simply not highlighted.
  private async mark(highlights: readonly Adapters.OutcomeHighlight[]): Promise<void> {
    const { locate, runOnAll } = this.scripting;
    if (locate === undefined || runOnAll === undefined) return;
    for (const highlight of highlights) {
      try {
        const elements = locate.call(this.scripting, highlight.projection);
        if (elements !== undefined) await runOnAll.call(this.scripting, markSource(highlight.projection.data, highlight.items), elements);
      } catch {
        // an unresolvable projection is not highlighted
      }
    }
  }

  // An unmarked destination only costs the drag its drop point; the source is still captured.
  private async markDestination(destination: Element): Promise<void> {
    try {
      await this.scripting.run<void>(MARK_DESTINATION_SOURCE, destination);
    } catch {
      // the replay then shows the grab without the drop
    }
  }

  // An unmarked element acted on only costs the gesture its action: the click is captured all the same.
  private async markActsOn(actsOn: Element): Promise<void> {
    try {
      await this.scripting.run<void>(MARK_ACTS_ON_SOURCE, actsOn);
    } catch {
      // the inventory then sees the click on the element clicked
    }
  }

  private async capture(element?: Element, byFocus = false): Promise<PageCapture | undefined> {
    const captureSource = captureSourceOf({ containers: this.containers, targets: this.targets, scopes: this.scopes }, byFocus);
    try {
      const first = await this.scripting.run<PageCapture | null>(captureSource, element);
      if (first !== null) return first;
      // A new document (first capture, or after a full navigation) has no agent yet.
      await this.scripting.run<void>(installSource(this.rrwebBundle()));
      return (await this.scripting.run<PageCapture | null>(captureSource, element)) ?? undefined;
    } catch {
      return undefined;
    }
  }
}

function readableLocator(field: 'targetLocator' | 'destinationLocator', locator: Adapters.SerializedLocator | undefined): Partial<Record<typeof field, Adapters.SerializedLocator>> {
  return locator === undefined ? {} : { [field]: locator };
}

function frameOf(capture: PageCapture): Pick<Adapters.DomKeyframe, 'url' | 'viewport' | 'scroll' | 'snapshot' | 'interactives' | 'screen'> {
  return {
    url: capture.url,
    viewport: capture.viewport,
    scroll: capture.scroll,
    snapshot: capture.snapshot,
    ...(capture.interactives !== undefined ? { interactives: capture.interactives } : {}),
    ...(capture.screen !== undefined ? { screen: capture.screen } : {}),
  };
}
