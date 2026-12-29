/** Where an object lies in the text of a JSON file, to add to it alone and leave the rest as the person wrote it. */
interface Span {
  readonly open: number;
  readonly close: number;
}

export function objectSpan(text: string, keys: readonly string[]): Span {
  let span = bracesFrom(text, text.indexOf('{'));
  for (const key of keys) span = memberObject(text, span, key);
  return span;
}

function memberObject(text: string, span: Span, key: string): Span {
  let depth = 0;
  for (let index = span.open + 1; index < span.close; index += 1) {
    const character = text[index];
    if (character === '"') {
      const end = stringEnd(text, index);
      const member = /^\s*:\s*\{/.exec(text.slice(end + 1));
      if (depth === 0 && member !== null && JSON.parse(text.slice(index, end + 1)) === key) return bracesFrom(text, end + member[0].length);
      index = end;
    } else if (character === '{' || character === '[') depth += 1;
    else if (character === '}' || character === ']') depth -= 1;
  }
  throw new Error(`"${key}" is not an object of its own in the file.`);
}

function bracesFrom(text: string, open: number): Span {
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"') index = stringEnd(text, index);
    else if (character === '{') depth += 1;
    else if (character === '}' && --depth === 0) return { open, close: index };
  }
  throw new Error('The file closes no object.');
}

function stringEnd(text: string, quote: number): number {
  for (let index = quote + 1; index < text.length; index += 1) {
    if (text[index] === '\\') index += 1;
    else if (text[index] === '"') return index;
  }
  return text.length;
}

export function lineIndentAt(text: string, index: number): string {
  const lineStart = text.lastIndexOf('\n', index) + 1;
  return /^[ \t]*/.exec(text.slice(lineStart))?.[0] ?? '';
}

/** A member after the last one of the object under `keys`, on the line it closes on. */
export function withMemberAdded(text: string, keys: readonly string[], member: string): string {
  const { close } = objectSpan(text, keys);
  const before = text.slice(0, close);
  const kept = before.replace(/\s*$/, '');
  return `${kept}${kept.endsWith('{') ? '' : ','} ${member}${before.slice(kept.length)}${text.slice(close)}`;
}

export function hasMember(text: string, keys: readonly string[]): boolean {
  const members = keys.reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], JSON.parse(text));
  return members !== undefined;
}

/** A text of the object under `keys` replaced by another value, everything around it left as the person wrote it. */
export function withMemberReplaced(text: string, keys: readonly string[], member: string, value: string): string {
  const { open, close } = objectSpan(text, keys);
  const former = new RegExp(`("${member}"\\s*:\\s*)"(?:[^"\\\\]|\\\\.)*"`);
  const object = text.slice(open, close);
  if (!former.test(object)) throw new Error(`"${member}" is not a text of the object.`);
  return `${text.slice(0, open)}${object.replace(former, (_match, key: string) => `${key}${value}`)}${text.slice(close)}`;
}
