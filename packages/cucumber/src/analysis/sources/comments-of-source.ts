import { closingSlashOf } from '../../support/text/source-tokens';

/** A comment of a source, its delimiters included; `end` is past its last character. */
export interface SourceComment {
  readonly kind: 'line' | 'block';
  readonly start: number;
  readonly end: number;
}

/**
 * The comments of a TypeScript or JavaScript source, in order. What a string, the text of a template, a regular
 * expression or the text of a JSX element holds is no comment; what an expression written in one of the last two holds
 * is read as code. A block comment left open is none: it would hide the rest of a file being typed.
 */
export function commentsOf(source: string): SourceComment[] {
  return new CommentReader(source).read();
}

const WORD = /[\p{L}\p{N}_$]+/uy;
const TAG_NAME = /[\p{L}_$][\p{L}\p{N}_$.:-]*/uy;
const CLOSING_TAG = /<\/([\p{L}_$][\p{L}\p{N}_$.:-]*)?/gu;
const BLANKS = /\s*/y;
const KEYWORDS_BEFORE_AN_EXPRESSION = new Set(['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'new', 'delete', 'void', 'throw', 'instanceof', 'yield', 'await']);
// After one of these, or a keyword a value follows but `do` and `else`, a brace opens an object; elsewhere it opens a block.
const SIGNS_BEFORE_AN_OBJECT = '(,=:[&|?+-*/%^~<!';
const KEYWORDS_BEFORE_A_CONDITION = new Set(['if', 'while', 'for', 'with']);

class CommentReader {
  private readonly comments: SourceComment[] = [];
  // Tried once: an element read again within one that failed would otherwise be tried at each level.
  private readonly notElements = new Set<number>();
  private lastClosingTags: ReadonlyMap<string, number> | undefined;

  constructor(private readonly text: string) {}

  read(): SourceComment[] {
    this.readCode(0, false);
    return this.comments;
  }

  /** Reads code from `from`; that of a hole up to the brace that closes it, whose index is returned, else to the end. */
  private readCode(from: number, isHole: boolean): number {
    const { text } = this;
    // What tells a regular expression from a division, and an element from a comparison: whether a value may start here.
    let startsValue = true;
    let afterCondition = false;
    let previous = '';
    const isObject: boolean[] = [];
    const conditions: boolean[] = [];
    let index = from;
    while (index < text.length) {
      const character = text[index]!;
      if (/\s/.test(character)) {
        index += 1;
        continue;
      }
      const pastComment = this.commentAt(index);
      if (pastComment !== undefined) {
        index = pastComment;
        continue;
      }
      const word = matchedAt(WORD, text, index);
      if (word !== undefined) {
        const isProperty = (text[index - 1] === '.' && text[index - 2] !== '.') || text[index - 1] === '#';
        startsValue = !isProperty && KEYWORDS_BEFORE_AN_EXPRESSION.has(word);
        // `for await (…)`: the parenthesis still opens a condition.
        afterCondition = !isProperty && (KEYWORDS_BEFORE_A_CONDITION.has(word) || (word === 'await' && afterCondition));
        previous = isProperty ? '' : word;
        index += word.length;
        continue;
      }
      if (character === '}' && isHole && isObject.length === 0) return index;
      if (character === '{') isObject.push(opensObject(previous));
      else if (character === '(') conditions.push(afterCondition);
      let token = this.tokenAt(index, startsValue);
      if (character === ')') token = { ...token, startsValue: conditions.pop() ?? false };
      // `{} / 2` divides an object; what follows a block is a statement of its own.
      else if (character === '}') token = { ...token, startsValue: isObject.pop() !== true };
      previous = character === '>' && text[index - 1] === '=' ? '=>' : character;
      startsValue = token.startsValue;
      afterCondition = false;
      index = token.next;
    }
    return text.length;
  }

  /** Where a literal or a sign ends, and whether a value may start after it, given whether one might at it. */
  private tokenAt(index: number, startsValue: boolean): { readonly next: number; readonly startsValue: boolean } {
    const { text } = this;
    const character = text[index]!;
    const pastLiteral = this.pastLiteral(index, startsValue);
    if (pastLiteral !== undefined) return { next: pastLiteral, startsValue: false };
    // `count++ / 2` divides: what stood before the pair still stands.
    if ((character === '+' || character === '-') && text[index + 1] === character) return { next: index + 2, startsValue };
    // `x! / 2` divides a value asserted non-null, `!/re/.test(s)` negates a test: a `!` changes nothing.
    if (character === '!') return { next: index + 1, startsValue };
    if (text.startsWith('...', index)) return { next: index + 3, startsValue: true };
    return { next: index + 1, startsValue: character !== '.' && character !== ']' };
  }

  /** Past the string, template, regular expression or element opened at `index`; undefined when none is. */
  private pastLiteral(index: number, startsValue: boolean): number | undefined {
    const character = this.text[index];
    if (character === "'" || character === '"') return pastString(this.text, index);
    if (character === '`') return this.pastTemplate(index);
    if (!startsValue) return undefined;
    if (character === '<') return this.pastElement(index);
    const closing = character === '/' ? closingSlashOf(this.text, index) : undefined;
    return closing === undefined ? undefined : closing + 1;
  }

  /** Notes the comment opened at `index`, and answers where it ends; undefined when none is. */
  private commentAt(index: number): number | undefined {
    const { text } = this;
    if (text[index] !== '/') return undefined;
    if (text[index + 1] === '/') {
      const lineEnd = text.indexOf('\n', index);
      return this.note('line', index, lineEnd === -1 ? text.length : lineEnd);
    }
    if (text[index + 1] !== '*') return undefined;
    const close = text.indexOf('*/', index + 2);
    return close === -1 ? index + 2 : this.note('block', index, close + 2);
  }

  private note(kind: SourceComment['kind'], start: number, end: number): number {
    this.comments.push({ kind, start, end });
    return end;
  }

  private pastTemplate(opening: number): number {
    const { text } = this;
    for (let index = opening + 1; index < text.length; index += 1) {
      if (text[index] === '\\') index += 1;
      else if (text[index] === '`') return index + 1;
      else if (text.startsWith('${', index)) index = this.readCode(index + 2, true);
    }
    return text.length;
  }

  /** Past the JSX element opened at `opening`; undefined when none closes there: the type parameters of an arrow, an assertion. */
  private pastElement(opening: number): number | undefined {
    if (this.notElements.has(opening)) return undefined;
    const noted = this.comments.length;
    const end = this.elementFrom(opening);
    if (end !== undefined) return end;
    this.comments.length = noted;
    this.notElements.add(opening);
    return undefined;
  }

  private elementFrom(opening: number): number | undefined {
    const { text } = this;
    const name = matchedAt(TAG_NAME, text, opening + 1) ?? '';
    let index = opening + 1 + name.length;
    if (name === '') return text[index] === '>' ? this.pastChildren(index + 1, name) : undefined;
    while (index < text.length) {
      const character = text[index]!;
      const pastComment = this.commentAt(index);
      if (pastComment !== undefined) index = pastComment;
      else if (text.startsWith('/>', index)) return index + 2;
      else if (character === '>') return this.pastChildren(index + 1, name);
      else if (character === '{') index = this.readCode(index + 1, true) + 1;
      else if (character === "'" || character === '"') {
        // The value of an attribute escapes nothing, and may run over lines.
        const close = text.indexOf(character, index + 1);
        if (close === -1) return undefined;
        index = close + 1;
      } else if (character === '<') {
        const pastValue = this.pastElement(index);
        if (pastValue === undefined) return undefined;
        index = pastValue;
      } else {
        const passed = matchedAt(TAG_NAME, text, index)?.length ?? (/[\s=]/.test(character) ? 1 : 0);
        if (passed === 0) return undefined;
        index += passed;
      }
    }
    return undefined;
  }

  private pastChildren(from: number, name: string): number | undefined {
    const { text } = this;
    // Most `<T>` that are no element are never closed: said at once, without reading the rest of the file as text.
    this.lastClosingTags ??= new Map([...text.matchAll(CLOSING_TAG)].map((tag) => [tag[1] ?? '', tag.index]));
    if ((this.lastClosingTags.get(name) ?? -1) < from) return undefined;
    let index = from;
    while (index < text.length) {
      if (text[index] === '{') index = this.readCode(index + 1, true) + 1;
      else if (text.startsWith('</', index)) {
        const closing = matchedAt(TAG_NAME, text, index + 2) ?? '';
        const end = pastBlanks(text, index + 2 + closing.length);
        return closing === name && text[end] === '>' ? end + 1 : undefined;
      } else if (text[index] === '<') {
        const pastChild = this.pastElement(index);
        if (pastChild === undefined) return undefined;
        index = pastChild;
      } else index += 1;
    }
    return undefined;
  }
}

function opensObject(previous: string): boolean {
  if (previous.length === 1 && SIGNS_BEFORE_AN_OBJECT.includes(previous)) return true;
  return KEYWORDS_BEFORE_AN_EXPRESSION.has(previous) && previous !== 'do' && previous !== 'else';
}

/** Past a string; one left open ends with its line. */
function pastString(text: string, opening: number): number {
  for (let index = opening + 1; index < text.length; index += 1) {
    if (text[index] === '\\') index += 1;
    else if (text[index] === text[opening]) return index + 1;
    else if (text[index] === '\n') return index;
  }
  return text.length;
}

function pastBlanks(text: string, index: number): number {
  return index + (matchedAt(BLANKS, text, index)?.length ?? 0);
}

function matchedAt(pattern: RegExp, text: string, index: number): string | undefined {
  pattern.lastIndex = index;
  return pattern.exec(text)?.[0];
}
