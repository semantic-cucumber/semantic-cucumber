/** A replay frame as the sign-in reads it: whom `authenticate()` was signing in when it was taken, and whether it failed. */
export interface SignInFrame {
  readonly signingIn?: string;
  readonly failed?: boolean;
}

/**
 * Whether the replay passes the frame. A sign-in prepares the actor, as a Given would: told every time, it would only
 * delay each scenario. The screen it failed on is shown, since nothing else would tell why the scenario stopped.
 */
export function passedInReplay(frame: SignInFrame): boolean {
  return frame.signingIn !== undefined && frame.failed !== true;
}

/**
 * The actor whose sign-in the replay passed right before this frame it shows. The page that sign-in left was never seen
 * arriving, so the frame starts from a new tab.
 */
export function signedInBefore(frames: readonly SignInFrame[], index: number): string | undefined {
  const frame = frames[index];
  const before = frames[index - 1];
  return frame !== undefined && !passedInReplay(frame) && before !== undefined && passedInReplay(before) ? before.signingIn : undefined;
}
