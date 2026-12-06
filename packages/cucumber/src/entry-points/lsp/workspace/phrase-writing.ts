import { parsePhrase } from '../../../vocabulary/steps/phrase';

/**
 * The step a phrase reads with these values in its placeholders, in order: optional text left out, the first of each
 * alternative taken. What the assistants write in a feature, so that the definition they target matches it.
 */
export function writePhrase(pattern: string, values: readonly string[]): string {
  const { template } = parsePhrase(pattern);
  let written = '';
  let optional = 0;
  for (let index = 0; index < template.length; index += 1) {
    const character = template[index]!;
    if (character === '\\') {
      if (optional === 0) written += template[index + 1] ?? '';
      index += 1;
    } else if (character === '(') optional += 1;
    else if (character === ')') optional -= 1;
    else if (optional > 0) continue;
    else if (character === '{') {
      const end = template.indexOf('}', index);
      written += values[Number(template.slice(index + '{slot'.length, end))] ?? '';
      index = end;
    } else if (character === '/') index = endOfAlternative(template, index);
    else written += character;
  }
  return written.replace(/\s{2,}/g, ' ').trim();
}

/** The alternatives after the first run up to the next space or the end. */
function endOfAlternative(template: string, slash: number): number {
  let index = slash;
  while (index + 1 < template.length && !/\s/.test(template[index + 1]!)) index += 1;
  return index;
}
