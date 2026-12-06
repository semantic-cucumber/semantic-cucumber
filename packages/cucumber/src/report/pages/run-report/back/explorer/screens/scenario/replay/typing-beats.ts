/** A moment of a typing: the whole field as it shows then, and how long it shows so. */
export interface TypingBeat {
  readonly kind: 'type';
  readonly text: string;
  readonly duration: number;
}

// Past these, a reader has understood that something is being typed: the rest only makes them wait.
const LETTERS_TYPED_ONE_BY_ONE = 10;
const HURRIED_BEATS = 20;
const HURRIED_BEAT_MS = 50;

/**
 * The typing of `text` after what the field already holds. Its first letters come one by one at the
 * typist's pace; the rest of a long text, an address of hundreds of characters, comes several letters at a time.
 */
export function typingBeats(alreadyThere: string, text: string, keystrokeMs: number): TypingBeat[] {
  const letters = [...text];
  const oneByOne = letters.slice(0, LETTERS_TYPED_ONE_BY_ONE);
  return [...keystrokes(alreadyThere, oneByOne, keystrokeMs), ...hurried(alreadyThere + oneByOne.join(''), letters.slice(LETTERS_TYPED_ONE_BY_ONE))];
}

function keystrokes(alreadyThere: string, letters: readonly string[], keystrokeMs: number): TypingBeat[] {
  return letters.map((_, index) => ({
    kind: 'type',
    text: alreadyThere + letters.slice(0, index + 1).join(''),
    duration: followsAPause(letters[index - 1]) ? keystrokeMs * 2 : keystrokeMs,
  }));
}

// A typist marks a pause after a space or a punctuation mark.
function followsAPause(previousLetter: string | undefined): boolean {
  return previousLetter !== undefined && /[\s,.;:!?]/.test(previousLetter);
}

function hurried(alreadyThere: string, letters: readonly string[]): TypingBeat[] {
  const beats = Math.min(letters.length, HURRIED_BEATS);
  return Array.from({ length: beats }, (_, beat) => ({
    kind: 'type',
    text: alreadyThere + letters.slice(0, Math.ceil(((beat + 1) * letters.length) / beats)).join(''),
    duration: HURRIED_BEAT_MS,
  }));
}
