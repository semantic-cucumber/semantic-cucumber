/** The ways of doing a step: one sentence, several paths to the same result. */

import type { Legacy } from './legacy';
import { VARIANT_MARK, parseVariantName } from '../../configuration/project/variant-names';

type Callback = (this: unknown, ...args: unknown[]) => unknown;

/**
 * The way the running scenario plays, and whether a step played it.
 *
 * A variant in which no step knew its way would pass while testing nothing new: the plan and
 * the steps disagree, and that must fail rather than go green.
 */
export class WaySelection {
  private way: string | undefined;
  private played = false;

  enter(scenarioName: string): void {
    this.way = parseVariantName(scenarioName).way;
    this.played = false;
  }

  current(): string | undefined {
    return this.way;
  }

  markPlayed(): void {
    this.played = true;
  }

  /** The way the scenario was meant to play and no step did, if any. */
  leave(): string | undefined {
    const missed = this.way !== undefined && !this.played ? this.way : undefined;
    this.way = undefined;
    this.played = false;
    return missed;
  }
}

/** What a step needs to choose its way: the selection, and the hooks that feed it, installed on first use. */
export interface WayDependencies {
  readonly selection: WaySelection;
  readonly install: () => void;
  readonly declared: () => boolean;
}

export interface StepWithWays {
  readonly pattern: string;
  readonly operation: string;
}

/** The chain a When of an actor returns: each `.via` adds an alternative to its default way. */
export interface Ways<Code = Callback> extends Legacy {
  via(label: string, way: Code): Ways<Code>;
}

/** The alternatives of a default way, as `choosingWay` keeps them. */
export interface WayAlternatives {
  via(label: string, way: Callback): WayAlternatives;
}

/**
 * Wraps the default way so that the step plays the way the running variant names.
 *
 * Every way receives exactly what the default way receives: the arity exposed to Cucumber stays the
 * default's, and a way asking for more than the sentence supplies would read nothing. The default
 * way is named as soon as there is another: ways are peers, none is an unnamed « reference ».
 */
export function choosingWay(
  reference: Callback,
  step: StepWithWays,
  dependencies: WayDependencies | undefined,
  supplied: number = reference.length,
  defaultLabel?: string,
): { readonly code: Callback; readonly ways: WayAlternatives; readonly leftUnplayed: () => void } {
  const { pattern } = step;
  const alternatives = new Map<string, Callback>();
  if (defaultLabel !== undefined) refuseInvalidLabel(pattern, defaultLabel);

  const code = function (this: unknown, ...args: unknown[]): unknown {
    const way = dependencies === undefined ? undefined : alternatives.get(dependencies.selection.current() ?? '');
    if (way === undefined) return reference.apply(this, args);
    dependencies?.selection.markPlayed();
    return way.apply(this, args);
  };
  Object.defineProperty(code, 'length', { value: reference.length });

  const ways: WayAlternatives = {
    via(label, way) {
      if (dependencies === undefined) throw waysUnavailable(pattern);
      if (defaultLabel === undefined) throw unnamedDefaultWay(step, label);
      refuseInvalidWay(pattern, label, way, Math.max(supplied, reference.length), new Set([defaultLabel, ...alternatives.keys()]));
      dependencies.install();
      alternatives.set(label, way);
      return ways;
    },
  };

  // A step a refusal skipped knows the way of its variant all the same: the variant proves nothing, and must not fail.
  const leftUnplayed = (): void => {
    if (alternatives.has(dependencies?.selection.current() ?? '')) dependencies?.selection.markPlayed();
  };

  return { code: code as Callback, ways, leftUnplayed };
}

function refuseInvalidWay(
  pattern: string,
  label: unknown,
  way: unknown,
  supplied: number,
  known: ReadonlySet<string>,
): void {
  refuseInvalidLabel(pattern, label);
  if (known.has(label as string)) {
    throw new Error(`"${pattern}" declares two ways named "${String(label)}": a label designates a single way.`);
  }
  if (typeof way !== 'function') {
    throw new Error(`"${pattern}": way "${String(label)}" must be a callback ({ …placeholders }).`);
  }
  if (way.length > supplied) {
    throw new Error(
      `"${pattern}": way "${String(label)}" expects ${way.length} argument(s), the step supplies ${supplied}. ` +
        'A way receives what the default way receives: the placeholders, by name.',
    );
  }
}

function refuseInvalidLabel(pattern: string, label: unknown): void {
  if (typeof label !== 'string' || label.trim() === '') {
    throw new Error(
      `"${pattern}": a way is named by a non-empty literal label — ` +
        'the analysis reads it without running, the report displays it.',
    );
  }
  if (label.includes(VARIANT_MARK)) {
    throw new Error(`"${pattern}": label "${label}" contains "${VARIANT_MARK.trim()}", which is reserved for variant names.`);
  }
}

function unnamedDefaultWay({ pattern, operation }: StepWithWays, label: string): Error {
  return new Error(
    `"${pattern}" declares way "${label}" without naming its default way: all ways are ` +
      `equal and all are named. Write When.${operation}('${pattern}', '‹default way›', callback).via('${label}', …).`,
  );
}

function waysUnavailable(pattern: string): Error {
  return new Error(
    `"${pattern}": ways (.via) are only available on When.ActorPerforms and When.ActorInteractsWithUI.`,
  );
}

type ScenarioHook = (handler: (parameter: { readonly pickle?: { readonly name?: string } }) => void) => void;

/**
 * The hooks that tell the selection which scenario runs, installed once and only when a step
 * declares a way: a corpus without `.via` gets no extra hook.
 */
export function wayDependencies(before: ScenarioHook, after: ScenarioHook): WayDependencies {
  const selection = new WaySelection();
  let installed = false;
  return {
    selection,
    declared: () => installed,
    install: () => {
      if (installed) return;
      installed = true;
      before((parameter) => selection.enter(parameter.pickle?.name ?? ''));
      after(() => {
        const missed = selection.leave();
        if (missed !== undefined) {
          throw new Error(
            `Variant "via ${missed}" played no way of that name: no step of the scenario declares it.`,
          );
        }
      });
    },
  };
}
