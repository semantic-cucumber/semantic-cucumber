/** A piece of a source file, with the line it starts on. */
export interface SourceText {
  readonly line: number;
  /** A template literal's substitutions read as `${}`. */
  readonly text: string;
}

/** A string literal; `title` when it names a test (`it`, `describe`, `test`). */
export interface SourceLiteral extends SourceText {
  readonly title?: true;
}

export interface SourceParts {
  readonly literals: readonly SourceLiteral[];
  readonly comments: readonly SourceText[];
  readonly identifiers: readonly SourceText[];
}

// Accented letters and French quotes: English library text never needs them, French text almost always does.
const FRENCH_MARKERS = /[àâçéèêëîïôûùüÿœæÀÂÇÉÈÊËÎÏÔÛÙÜŸŒÆ«»]/u;
const TEST_TITLE_CALL = /\b(?:it|describe|test)(?:\.(?:each|only|skip|todo|concurrent|sequential))*(?:\([^()]*\))?\(\s*$/;
const IDENTIFIER_START = /[\p{L}_$]/u;
const IDENTIFIER_PART = /[\p{L}\p{N}_$]/u;

// Without accent, a phrase still gives its language away by its small words; a lone word may be data (a list of articles).
const FRENCH_SMALL_WORDS = /(?<![\w-])(?:le|la|les|des|du|une|est|sont|sans|avec|pour|dans|aucun|aucune|pas|sur|aux|cette)(?![\w-])/u;
const SEVERAL_WORDS = /\p{L}+[^\p{L}]+\p{L}+/u;

export function readsAsFrench(text: string): boolean {
  return FRENCH_MARKERS.test(text) || (FRENCH_SMALL_WORDS.test(text) && SEVERAL_WORDS.test(text));
}

/** Comments are not literals, so they are never reported here. */
export function frenchLiterals(source: string): SourceLiteral[] {
  return stringLiterals(source).filter((literal) => readsAsFrench(literal.text));
}

/** Guillemets alone do not make a comment French: English comments quote the report's own « » format. */
export function frenchComments(source: string): SourceText[] {
  return [...sourceParts(source).comments].filter((comment) => readsAsFrench(comment.text.replace(/[«»]/gu, '')));
}

export function frenchIdentifiers(source: string): SourceText[] {
  return [...sourceParts(source).identifiers].filter((identifier) => readsAsFrench(identifier.text));
}

/** Test data may be French on purpose; a test's title never is. */
export function frenchTestTitles(source: string): SourceLiteral[] {
  return frenchLiterals(source).filter((literal) => literal.title === true);
}

export function stringLiterals(source: string): SourceLiteral[] {
  return [...sourceParts(source).literals];
}

export function sourceParts(source: string): SourceParts {
  const literals: SourceLiteral[] = [];
  const comments: SourceText[] = [];
  const identifiers: SourceText[] = [];
  let index = 0;
  let line = 1;

  const advance = (count: number): void => {
    for (let step = 0; step < count && index < source.length; step += 1) {
      if (source[index] === '\n') line += 1;
      index += 1;
    }
  };

  const pushLiteral = (startLine: number, text: string, opening: number): void => {
    const title = TEST_TITLE_CALL.test(source.slice(Math.max(0, opening - 200), opening));
    literals.push(title ? { line: startLine, text, title: true } : { line: startLine, text });
  };

  const readQuoted = (quote: string): void => {
    const startLine = line;
    const opening = index;
    advance(1);
    let text = '';
    while (index < source.length && source[index] !== quote && source[index] !== '\n') {
      if (source[index] === '\\') {
        text += source.slice(index, index + 2);
        advance(2);
        continue;
      }
      text += source[index];
      advance(1);
    }
    advance(1);
    pushLiteral(startLine, text, opening);
  };

  // A template's substitutions are code: scanned for their own literals, read as `${}` in the template's text.
  const readTemplate = (): void => {
    const startLine = line;
    const opening = index;
    advance(1);
    let text = '';
    while (index < source.length && source[index] !== '`') {
      if (source[index] === '\\') {
        text += source.slice(index, index + 2);
        advance(2);
        continue;
      }
      if (source.startsWith('${', index)) {
        advance(2);
        readCode('}');
        advance(1);
        text += '${}';
        continue;
      }
      text += source[index];
      advance(1);
    }
    advance(1);
    pushLiteral(startLine, text, opening);
  };

  const readComment = (end: number): void => {
    const startLine = line;
    const text = source.slice(index, end);
    advance(end - index);
    comments.push({ line: startLine, text });
  };

  const readIdentifier = (): void => {
    const startLine = line;
    let text = '';
    while (index < source.length && IDENTIFIER_PART.test(source[index]!)) {
      text += source[index];
      advance(1);
    }
    identifiers.push({ line: startLine, text });
  };

  // A slash opens a regular expression where an operand is expected, not after a value.
  const opensRegularExpression = (): boolean => {
    const before = source.slice(0, index).trimEnd();
    return before === '' || /[(,=:[!&|?{};+\-*%<>~^]$/.test(before) || /\b(return|typeof|case|in|of)$/.test(before);
  };

  const skipRegularExpression = (): void => {
    advance(1);
    let inClass = false;
    while (index < source.length && source[index] !== '\n') {
      const character = source[index];
      if (character === '\\') {
        advance(2);
        continue;
      }
      if (character === '[') inClass = true;
      else if (character === ']') inClass = false;
      else if (character === '/' && !inClass) break;
      advance(1);
    }
    advance(1);
  };

  const readCode = (closing?: string): void => {
    let depth = 0;
    while (index < source.length) {
      const character = source[index]!;
      if (closing !== undefined && character === closing && depth === 0) return;
      if (source.startsWith('//', index)) {
        const end = source.indexOf('\n', index);
        readComment(end === -1 ? source.length : end);
      } else if (source.startsWith('/*', index)) {
        const end = source.indexOf('*/', index + 2);
        readComment(end === -1 ? source.length : end + 2);
      } else if (character === '/' && opensRegularExpression()) {
        skipRegularExpression();
      } else if (character === "'" || character === '"') {
        readQuoted(character);
      } else if (character === '`') {
        readTemplate();
      } else if (IDENTIFIER_START.test(character)) {
        readIdentifier();
      } else {
        if (character === '{') depth += 1;
        if (character === '}') depth -= 1;
        advance(1);
      }
    }
  };

  readCode();
  return { literals, comments, identifiers };
}
