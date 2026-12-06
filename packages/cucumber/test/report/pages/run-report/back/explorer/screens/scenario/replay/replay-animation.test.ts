import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../../../../../src/i18n';
import { createReplayAnimator } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/replay/replay-animation';

const animator = createReplayAnimator({ typingDelay: 50 });
const fr = createTranslator(CATALOGS.fr, 'fr');
const en = createTranslator(CATALOGS.en, 'en');
const FIELD = { x: 100, y: 200, width: 300, height: 40 };
const ORIGIN = { x: 640, y: 360 };

describe('createReplayAnimator', () => {
  it('brings the cursor onto the target then clicks, for a click', () => {
    const beats = animator.beats({ verb: 'click' }, ORIGIN, FIELD);
    expect(beats.map((beat) => beat.kind)).toEqual(['move', 'press', 'settle']);
    expect(beats[0]).toMatchObject({ from: ORIGIN, to: { x: 250, y: 220 } });
  });

  it('clicks in the field to focus it, then types the value letter by letter', () => {
    const beats = animator.beats({ verb: 'fill', value: 'Abc' }, ORIGIN, FIELD);
    expect(beats.map((beat) => beat.kind)).toEqual(['move', 'press', 'focus', 'type', 'type', 'type', 'settle']);
    expect(beats.filter((beat) => beat.kind === 'type').map((beat) => (beat as { text: string }).text)).toEqual(['A', 'Ab', 'Abc']);
  });

  it('aims at the start of an input field, where one clicks to type', () => {
    const [move] = animator.beats({ verb: 'fill', value: 'x' }, ORIGIN, FIELD);
    expect(move).toMatchObject({ to: { x: 124, y: 220 } });
  });

  it('aims where its gesture first brings the cursor: the middle of a button, the start of a field', () => {
    for (const gesture of [{ verb: 'click' }, { verb: 'fill', value: 'x' }, { verb: 'clear' }]) {
      const [move] = animator.beats(gesture, ORIGIN, FIELD);
      expect(animator.aimAt(gesture, FIELD), gesture.verb).toEqual((move as { to: object }).to);
    }
  });

  it('pauses after a space, as a human typing does', () => {
    const types = animator.beats({ verb: 'fill', value: 'a b' }, ORIGIN, FIELD).filter((beat) => beat.kind === 'type');
    expect(types.map((beat) => beat.duration)).toEqual([50, 50, 100]);
  });

  it('opens the list, points at the option, clicks and chooses, for a select', () => {
    const beats = animator.beats({ verb: 'select', value: 'Done' }, ORIGIN, FIELD);
    expect(beats.map((beat) => beat.kind)).toEqual(['move', 'press', 'open', 'pointOption', 'press', 'choose']);
    expect(beats.at(-1)).toMatchObject({ value: 'Done' });
  });

  it('goes to the box, clicks and checks it, or unchecks it', () => {
    const checking = animator.beats({ verb: 'check' }, ORIGIN, FIELD);
    expect(checking.map((beat) => beat.kind)).toEqual(['move', 'press', 'toggle', 'settle']);
    expect(checking[2]).toMatchObject({ checked: true });
    expect(animator.beats({ verb: 'uncheck' }, ORIGIN, FIELD)[2]).toMatchObject({ checked: false });
  });

  it('lingers on the hovered element without clicking', () => {
    expect(animator.beats({ verb: 'hover' }, ORIGIN, FIELD).map((beat) => beat.kind)).toEqual(['move', 'settle']);
  });

  it('gives the focus to the element without moving the mouse nor clicking, and lingers on it', () => {
    expect(animator.beats({ verb: 'focus' }, ORIGIN, FIELD).map((beat) => beat.kind)).toEqual(['focus', 'settle']);
  });

  it('clicks in the field then clears it, for a clear', () => {
    expect(animator.beats({ verb: 'clear' }, ORIGIN, FIELD).map((beat) => beat.kind)).toEqual(['move', 'press', 'focus', 'erase', 'settle']);
  });

  it('shows the key pressed without moving the mouse', () => {
    expect(animator.beats({ verb: 'press', value: 'Escape' }, ORIGIN)).toEqual([{ kind: 'key', key: 'Escape', duration: 700 }]);
  });

  it('grabs the element, carries it to the drop zone and releases it there', () => {
    const column = { x: 800, y: 100, width: 200, height: 400 };
    const beats = animator.beats({ verb: 'dragTo' }, ORIGIN, FIELD, { destination: column });
    expect(beats.map((beat) => beat.kind)).toEqual(['move', 'grab', 'drag', 'drop', 'settle']);
    expect(beats[2]).toMatchObject({ from: { x: 250, y: 220 }, to: { x: 900, y: 300 } });
    expect(beats[2]!.duration).toBeGreaterThan(animator.moveDuration({ x: 250, y: 220 }, { x: 900, y: 300 }));
  });

  it('lays the carried element aligned in the zone, held where it was grabbed', () => {
    const row = { x: 90, y: 190, width: 600, height: 50 };
    const column = { x: 200, y: 400, width: 880, height: 50 };
    const drag = animator.beats({ verb: 'dragTo' }, ORIGIN, FIELD, { destination: column, carried: row }).find((beat) => beat.kind === 'drag');
    expect(drag).toMatchObject({ from: { x: 250, y: 220 }, to: { x: 360, y: 430 } });
  });

  it('only grabs when the drop zone was not captured', () => {
    expect(animator.beats({ verb: 'dragTo' }, ORIGIN, FIELD).map((beat) => beat.kind)).toEqual(['move', 'press', 'settle']);
  });

  it('plays nothing for a gesture whose target cannot be found', () => {
    expect(animator.beats({ verb: 'click' }, ORIGIN)).toEqual([]);
  });

  it('completes the default address of the app rather than retyping it', () => {
    expect(animator.addressEdit('http://localhost:4300/', 'http://localhost:4300/tasks')).toEqual({ kept: 'localhost:4300/', typed: 'tasks' });
  });

  it('keeps of the current address what it shares with the target, up to the last "/"', () => {
    expect(animator.addressEdit('http://localhost:4300/tasks', 'http://localhost:4300/activity')).toEqual({ kept: 'localhost:4300/', typed: 'activity' });
    expect(animator.addressEdit('http://localhost:4300/tasks/1', 'http://localhost:4300/tasks/2')).toEqual({ kept: 'localhost:4300/tasks/', typed: '2' });
  });

  it('retypes the whole address of another site', () => {
    expect(animator.addressEdit('http://localhost:4300/', 'https://example.org/')).toEqual({ kept: '', typed: 'example.org/' });
  });

  it('clicks at the end of the address, types the rest letter by letter then submits, for a navigation', () => {
    const bar = { x: 100, y: 10, width: 2, height: 20 };
    const beats = animator.beats({ verb: 'navigate', value: 'http://localhost:4300/tasks', url: 'http://localhost:4300/' }, ORIGIN, bar);
    expect(beats.map((beat) => beat.kind)).toEqual(['move', 'press', 'focus', 'type', 'type', 'type', 'type', 'type', 'key']);
    expect(beats[0]).toMatchObject({ to: { x: 101, y: 20 } });
    expect(beats.filter((beat) => beat.kind === 'type').map((beat) => (beat as { text: string }).text).at(-1)).toBe('localhost:4300/tasks');
    expect(beats.at(-1)).toMatchObject({ kind: 'key', key: 'Enter' });
  });

  it('spreads the scenario in time: a gesture lasts what it plays, a Then the pause made on it', () => {
    const line = animator.timeline(
      [
        { moment: 'gesture', step: 0, gesture: { verb: 'click' } },
        { moment: 'gesture', step: 1, gesture: { verb: 'fill', value: 'Abcdef' } },
        { moment: 'outcome', step: 2 },
      ],
      1400,
    );
    expect(line.starts[0]).toBe(0);
    expect(line.starts[1]).toBe(line.durations[0]);
    expect(line.durations[1]).toBeGreaterThan(line.durations[0]!);
    expect(line.durations[2]).toBe(1400);
    expect(line.total).toBe(line.durations.reduce((sum, duration) => sum + duration, 0));
  });

  it('groups into one chapter the consecutive frames of one step', () => {
    const line = animator.timeline(
      [
        { moment: 'gesture', step: 0, gesture: { verb: 'click' } },
        { moment: 'gesture', step: 0, gesture: { verb: 'click' } },
        { moment: 'outcome', step: 3 },
      ],
      1000,
    );
    expect(line.chapters).toEqual([
      { step: 0, start: 0, end: line.starts[2] },
      { step: 3, start: line.starts[2], end: line.total },
    ]);
  });

  it('gives no time to a frame the player passes', () => {
    const line = animator.timeline(
      [
        { moment: 'gesture', step: 0, skipped: true, gesture: { verb: 'fill', value: 'Ada' } },
        { moment: 'gesture', step: 0, gesture: { verb: 'click' } },
      ],
      1000,
    );

    expect(line.durations[0]).toBe(0);
    expect(line.starts[1]).toBe(0);
  });

  it('estimates a navigation from the address the frame had, not from an empty address', () => {
    const typed = (url: string) =>
      animator.timeline([{ moment: 'gesture', step: 0, url, gesture: { verb: 'navigate', value: 'http://localhost:4300/tasks' } }], 0).total;
    expect(typed('http://localhost:4300/')).toBeLessThan(typed('about:blank'));
  });

  it('seeks to the frame nearest an instant, never in the middle of a gesture', () => {
    const line = { starts: [0, 1000, 3000], durations: [1000, 2000, 1000], total: 4000, chapters: [] };
    expect(animator.frameAt(line, 400)).toBe(0);
    expect(animator.frameAt(line, 700)).toBe(1);
    expect(animator.frameAt(line, 3900)).toBe(2);
  });

  it('keeps what the previous Thens checked on the same screen', () => {
    const box = (y: number) => ({ x: 0, y, width: 100, height: 20 });
    const frames = [
      { moment: 'gesture', url: '/tasks' },
      { moment: 'outcome', step: 3, url: '/tasks', highlights: [{ nodeId: 7, box: box(10), matched: true }] },
      { moment: 'outcome', step: 4, url: '/tasks', highlights: [{ nodeId: 9, box: box(40), matched: false }] },
      { moment: 'outcome', step: 5, url: '/tasks', highlights: [{ nodeId: 12, box: box(70) }] },
    ];
    expect(animator.carriedMarks(frames, 3)).toEqual([
      { box: box(40), matched: false, step: 4 },
      { box: box(10), matched: true, step: 3 },
    ]);
  });

  it('forgets past checks after a gesture or a page change', () => {
    const box = { x: 0, y: 0, width: 1, height: 1 };
    expect(animator.carriedMarks([{ moment: 'outcome', url: '/a', highlights: [{ box }] }, { moment: 'gesture', url: '/a' }, { moment: 'outcome', url: '/a' }], 2)).toEqual([]);
    expect(animator.carriedMarks([{ moment: 'outcome', url: '/a', highlights: [{ box }] }, { moment: 'outcome', url: '/b' }], 1)).toEqual([]);
  });

  it('carries no check whose element drew nothing', () => {
    const box = (y: number) => ({ x: 0, y, width: 100, height: 20 });
    const frames = [
      { moment: 'outcome', url: '/a', highlights: [{ nodeId: 3, box: { x: 0, y: 0, width: 0, height: 0 }, matched: true }, { nodeId: 4, box: box(40), matched: true }] },
      { moment: 'outcome', url: '/a' },
    ];
    expect(animator.carriedMarks(frames, 1)).toEqual([{ box: box(40), matched: true }]);
  });

  it('carries nothing onto the frame of a gesture, nor what has no box', () => {
    const frames = [{ moment: 'outcome', url: '/a', highlights: [{ nodeId: 3 }] }, { moment: 'outcome', url: '/a' }, { moment: 'gesture', url: '/a' }];
    expect(animator.carriedMarks(frames, 1)).toEqual([]);
    expect(animator.carriedMarks(frames, 2)).toEqual([]);
  });

  it('names the target as the test designated it, in the reader\'s language', () => {
    expect(animator.describeTarget({ kind: 'role', role: 'button', name: 'New task' }, fr)).toBe('bouton « New task »');
    expect(animator.describeTarget({ kind: 'label', value: 'Title' }, fr)).toBe('champ « Title »');
    expect(animator.describeTarget({ kind: 'text', value: 'Carte' }, fr)).toBe('texte « Carte »');
    expect(animator.describeTarget({ kind: 'testId', value: 'drop-done' }, fr)).toBe('élément « drop-done »');
    expect(animator.describeTarget({ kind: 'css', value: '.task' }, fr)).toBe('élément .task');
    expect(animator.describeTarget({ kind: 'role', role: 'button', name: 'New task' }, en)).toBe('button “New task”');
  });

  it('keeps the role as is when it has no common name, and says nothing without a locator', () => {
    expect(animator.describeTarget({ kind: 'role', role: 'slider' }, fr)).toBe('slider');
    expect(animator.describeTarget(undefined, fr)).toBeUndefined();
    expect(animator.describeTarget({ kind: 'xpath', value: '//a' }, fr)).toBeUndefined();
  });

  it('gives the short name of the target, without which a label is only the verb', () => {
    expect(animator.targetName({ kind: 'role', role: 'button', name: 'Save' })).toBe('Save');
    expect(animator.targetName({ kind: 'label', value: 'Title' })).toBe('Title');
    expect(animator.targetName({ kind: 'css', value: '.task' })).toBeUndefined();
  });

  it('starts and ends exactly at the ends of the path', () => {
    expect(animator.cursorAt(ORIGIN, FIELD, 0)).toEqual(ORIGIN);
    const end = animator.cursorAt(ORIGIN, { x: 250, y: 220 }, 1);
    expect(end.x).toBeCloseTo(250);
    expect(end.y).toBeCloseTo(220);
  });

  it('follows an arc rather than a straight line', () => {
    const middle = animator.cursorAt({ x: 0, y: 0 }, { x: 400, y: 0 }, 0.5);
    expect(Math.abs(middle.y)).toBeGreaterThan(10);
  });

  it('takes longer to go further, within human bounds', () => {
    const near = animator.moveDuration(ORIGIN, { x: 650, y: 360 });
    const far = animator.moveDuration(ORIGIN, { x: 0, y: 0 });
    expect(near).toBeLessThan(far);
    expect(near).toBeGreaterThanOrEqual(260);
    expect(far).toBeLessThanOrEqual(900);
  });

  it('works once its source is injected alone into a page', () => {
    const injected = new Function(`return (${createReplayAnimator.toString()})`)() as typeof createReplayAnimator;
    expect(injected().beats({ verb: 'click' }, ORIGIN, FIELD)).toHaveLength(3);
  });
});

describe('an event received', () => {
  it('comes from outside without the mouse moving: it is not a user gesture', () => {
    const beats = animator.beats({ verb: 'receive', value: 'productStockUpdated' }, ORIGIN);
    expect(beats).toEqual([{ kind: 'arrive', event: 'productStockUpdated', duration: expect.any(Number) }]);
  });
});

describe('a new page', () => {
  const { loadsNewPage, scrolledNodes } = createReplayAnimator();

  it('is recognised by a change of address, not by the first frame nor by the same page', () => {
    expect(loadsNewPage('http://app/orders', 'http://app/warehouse/1?sku=d')).toBe(true);
    expect(loadsNewPage('http://app/warehouse/1', 'http://app/warehouse/1')).toBe(false);
    expect(loadsNewPage(undefined, 'http://app/orders')).toBe(false);
  });

  it('finds the containers the app had scrolled, and how far', () => {
    const snapshot = {
      id: 1,
      childNodes: [
        { id: 2, attributes: {}, childNodes: [{ id: 3, attributes: { rr_scrollTop: 777 }, childNodes: [] }] },
        { id: 4, attributes: { rr_scrollLeft: 40 } },
      ],
    };
    expect(scrolledNodes(snapshot)).toEqual([
      { nodeId: 3, top: 777, left: 0 },
      { nodeId: 4, top: 0, left: 40 },
    ]);
  });
});

describe('outOfView', () => {
  const viewport = { width: 1280, height: 720 };
  const { outOfView } = createReplayAnimator();

  it('points out a target scrolled off the page, which the tool brought back on screen before acting', () => {
    expect(outOfView({ x: 1066, y: -50, width: 94, height: 40 }, viewport)).toBe(true);
    expect(outOfView({ x: 100, y: 700, width: 94, height: 40 }, viewport)).toBe(true);
  });

  it('leaves a fully visible target in place', () => {
    expect(outOfView({ x: 100, y: 300, width: 94, height: 40 }, viewport)).toBe(false);
  });
});

describe('checkToReveal', () => {
  const viewport = { width: 1280, height: 720 };
  const { checkToReveal } = createReplayAnimator();

  it('glides to a check below the fold, though an element that drew nothing lies at the origin', () => {
    expect(checkToReveal([{ x: 0, y: 0, width: 0, height: 0 }, { x: 100, y: 900, width: 300, height: 40 }], viewport)).toBe(1);
  });

  it('points out the first checked element when none is on screen: the tool reads the page without scrolling it', () => {
    expect(checkToReveal([{ x: 60, y: 1180, width: 300, height: 400 }, { x: 380, y: 1180, width: 300, height: 400 }], viewport)).toBe(0);
  });

  it('leaves the page in place as soon as a checked element is on screen', () => {
    expect(checkToReveal([{ x: 60, y: 1180, width: 300, height: 400 }, { x: 60, y: 200, width: 300, height: 80 }], viewport)).toBe(-1);
  });

  it('does nothing without a checked element', () => {
    expect(checkToReveal([], viewport)).toBe(-1);
  });
});
