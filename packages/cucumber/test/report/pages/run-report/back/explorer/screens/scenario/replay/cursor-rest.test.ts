import { describe, expect, it } from 'vitest';
import { cursorRestOf, restingCursor } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/replay/cursor-rest';

const BUTTON = { x: 1036, y: 489, width: 162, height: 40 };
const FIELD = { x: 100, y: 200, width: 300, height: 40 };
const VIEWPORT = { width: 1280, height: 720 };

const gesture = (verb: string, target?: object) => ({ gesture: { verb, ...(target !== undefined ? { target } : {}) } });

describe('the cursor of a frame reached by hand', () => {
  it('stands on the target of the gesture the frame is about to play, at the point the gesture aims at', () => {
    expect(restingCursor(cursorRestOf(gesture('click', { nodeId: 7 })), { verb: 'click' }, BUTTON, VIEWPORT)).toEqual({ x: 1117, y: 509 });
    expect(restingCursor(cursorRestOf(gesture('fill', { nodeId: 7 })), { verb: 'fill' }, FIELD, VIEWPORT)).toEqual({ x: 124, y: 220 });
  });

  it('is not shown on what a Then verified: nobody is known to point there', () => {
    expect(restingCursor(cursorRestOf({}), undefined, undefined, VIEWPORT)).toBeNull();
  });

  it('is not shown for a gesture that points at nothing in the page: a key pressed, an event received, an address typed', () => {
    for (const verb of ['press', 'receive', 'navigate']) expect(restingCursor(cursorRestOf(gesture(verb, {})), { verb }, BUTTON, VIEWPORT), verb).toBeNull();
  });

  it('is not shown for a focus given, which moves no mouse, though it has a target', () => {
    expect(restingCursor(cursorRestOf(gesture('focus', { nodeId: 7 })), { verb: 'focus' }, BUTTON, VIEWPORT)).toBeNull();
  });

  it('is not shown when the target cannot be found, or lies out of the window', () => {
    const rest = cursorRestOf(gesture('click', { nodeId: 7 }));

    expect(restingCursor(rest, { verb: 'click' }, undefined, VIEWPORT)).toBeNull();
    expect(restingCursor(rest, { verb: 'click' }, { ...BUTTON, y: 900 }, VIEWPORT)).toBeNull();
  });

  it('is left where playing put it when the frame was reached by playing', () => {
    expect(restingCursor(null, { verb: 'click' }, BUTTON, VIEWPORT)).toBeUndefined();
  });
});
