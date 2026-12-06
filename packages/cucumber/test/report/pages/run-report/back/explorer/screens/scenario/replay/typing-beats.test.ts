import { describe, expect, it } from 'vitest';
import { typingBeats } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/replay/typing-beats';

const KEYSTROKE = 70;
const durationOf = (beats: readonly { duration: number }[]) => beats.reduce((total, beat) => total + beat.duration, 0);
const LONG_ADDRESS = `?folder=${'a'.repeat(490)}`;

describe('typingBeats', () => {
  it('types a short text letter by letter, each beat showing the field so far', () => {
    expect(typingBeats('', 'Abc', KEYSTROKE).map((beat) => beat.text)).toEqual(['A', 'Ab', 'Abc']);
  });

  it('pauses after a space or a punctuation mark, as a typist does', () => {
    expect(typingBeats('', 'a b', KEYSTROKE).map((beat) => beat.duration)).toEqual([70, 70, 140]);
  });

  it('keeps before what is typed what the field already held', () => {
    expect(typingBeats('localhost:4300/', 'cart', KEYSTROKE).at(-1)?.text).toBe('localhost:4300/cart');
  });

  it('types the first ten letters of a long text at the same pace as a short one', () => {
    const beats = typingBeats('', LONG_ADDRESS, KEYSTROKE);

    expect(beats.slice(0, 10)).toEqual(typingBeats('', LONG_ADDRESS.slice(0, 10), KEYSTROKE));
  });

  it('hurries through the rest of a long text in one second at most, however long', () => {
    const rest = typingBeats('', LONG_ADDRESS, KEYSTROKE).slice(10);

    expect(durationOf(rest)).toBeLessThanOrEqual(1000);
    expect(durationOf(typingBeats('', `${LONG_ADDRESS}${LONG_ADDRESS}`, KEYSTROKE).slice(10))).toBeLessThanOrEqual(1000);
  });

  it('shows more of a long text at every beat, down to its last letter', () => {
    const shown = typingBeats('', LONG_ADDRESS, KEYSTROKE).map((beat) => beat.text);

    expect(shown.every((text, index) => index === 0 || (text.length > shown[index - 1]!.length && text.startsWith(shown[index - 1]!)))).toBe(true);
    expect(shown.at(-1)).toBe(LONG_ADDRESS);
  });

  it('hurries a text barely longer than ten letters letter by letter, without slowing down', () => {
    const rest = typingBeats('', 'abcdefghijkl', KEYSTROKE).slice(10);

    expect(rest.map((beat) => beat.text)).toEqual(['abcdefghijk', 'abcdefghijkl']);
    expect(rest.every((beat) => beat.duration <= KEYSTROKE)).toBe(true);
  });

  it('types nothing for an empty text', () => {
    expect(typingBeats('localhost:4300/', '', KEYSTROKE)).toEqual([]);
  });
});
