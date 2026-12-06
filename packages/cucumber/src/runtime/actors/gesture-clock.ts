/** When the step's last gesture began or ended, and which: what a step that plays gestures is paced by. */
interface LastGesture {
  readonly at: number;
  readonly gesture: string | undefined;
}

let last: LastGesture = { at: Date.now(), gesture: undefined };

export const gestureClock = {
  start(): void {
    last = { at: Date.now(), gesture: undefined };
  },
  touch(gesture: string): void {
    last = { at: Date.now(), gesture };
  },
  last(): LastGesture {
    return last;
  },
};
