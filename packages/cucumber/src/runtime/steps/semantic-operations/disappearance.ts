import { refuseNothingObserved } from '../../fact-checks/row-match';
import { shownAtStartOf } from '../../fact-checks/screen-occurrences';
import { PhraseStep } from '../phrase-step';
import { type Callback, madeByTheLibrary, refusePositionalCallback } from './callbacks';

/**
 * Nothing disappears from what was not there: a disappearance, or its absence, first needs an occurrence shown when the
 * When began. Under `.not`, one the filter keeps, so that « the pen stays in the cart » fails on a cart without a pen.
 * The callback, or the filter, is the one written, wrapped: its arguments stay those it was given.
 */
export function requiringShownAtStart(step: PhraseStep, verb: string, element: string, rest: readonly unknown[], absent: boolean): unknown[] {
  const written = rest.find((value): value is Callback => typeof value === 'function');
  if (written !== undefined) refusePositionalCallback(written, step.phrase.source, 2, `${verb} ${absent ? 'filter' : 'check'}`);
  const others = rest.filter((value) => value !== written);
  const wrapped = absent ? stayingFilter(element, written) : disappearanceCheck(element, written);
  return [...others, wrapped];
}

function disappearanceCheck(element: string, written: Callback | undefined): Callback {
  const requiringShown = function (this: unknown, gone: unknown, named: unknown): unknown {
    if (shownAtStartOf(gone).length === 0) throw notShownAtStart(element, 'it could not disappear');
    if (written !== undefined) return written.call(this, gone, named);
    refuseNothingObserved(gone);
    return undefined;
  };
  // With a check written, that check is what verifies, and it is held to verify something.
  return written === undefined ? madeByTheLibrary(requiringShown) : requiringShown;
}

function stayingFilter(element: string, written: Callback | undefined): Callback {
  return madeByTheLibrary(function (this: unknown, gone: unknown, named: unknown): unknown {
    const atStart = shownAtStartOf(gone);
    const kept = written === undefined ? atStart : written.call(this, atStart, named);
    if (Array.isArray(kept) && kept.length === 0) throw notShownAtStart(element, 'it could not stay shown');
    return written === undefined ? gone : written.call(this, gone, named);
  });
}

function notShownAtStart(element: string, consequence: string): Error {
  return new Error(`${element} was not shown when the When began: ${consequence}.`);
}
