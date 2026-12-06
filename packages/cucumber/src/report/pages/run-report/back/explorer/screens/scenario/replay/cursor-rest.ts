import { createReplayAnimator, type ReplayGestureShape, type ReplayPoint, type ReplayRect } from './replay-animation';

export interface CursorRestFrame {
  readonly gesture?: ReplayGestureShape & { readonly target?: object };
}

// Reached by hand, a frame shows the cursor only where it is known to point: on the target of the gesture it is about
// to play. A Then points at nothing, and where an earlier gesture left the cursor on another capture of the page,
// scrolled otherwise, is not known. Reached by playing, the cursor stays where the gestures took it.
export type CursorRest = 'onTarget' | 'hidden';

const animator = createReplayAnimator();
// A key, an event and an address typed in the bar point at nothing of the page, a focus given moves no mouse.
const POINTS_AT_NOTHING = new Set(['press', 'receive', 'navigate', 'focus']);

export function cursorRestOf(frame: CursorRestFrame): CursorRest {
  const gesture = frame.gesture;
  return gesture?.target !== undefined && !POINTS_AT_NOTHING.has(gesture.verb) ? 'onTarget' : 'hidden';
}

/** The cursor of a frame reached by hand: null when none is shown, undefined when it was reached by playing. */
export function restingCursor(
  rest: CursorRest | null,
  gesture: ReplayGestureShape | undefined,
  shownTarget: ReplayRect | undefined,
  viewport: { readonly width: number; readonly height: number },
): ReplayPoint | null | undefined {
  if (rest === null) return undefined;
  if (rest === 'hidden' || gesture === undefined || shownTarget === undefined || animator.outOfView(shownTarget, viewport)) return null;
  return animator.aimAt(gesture, shownTarget);
}
