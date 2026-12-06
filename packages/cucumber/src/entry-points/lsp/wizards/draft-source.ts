/** A value not answered yet, put in a template where its answer will go; never a character of code. */
export const UNANSWERED = '⁣';

const SHOWN = '…';
const QUOTED = new RegExp(`(['"\`])${UNANSWERED}\\1`, 'g');

/**
 * The code a preview shows while questions are left: a line that only says what is not answered yet is left out, so
 * each answer brings its own line; an answer missing inside a line that stands already reads `…`.
 */
export function drafted(source: string): string {
  return source
    .split('\n')
    .flatMap((line) => {
      if (!line.includes(UNANSWERED)) return [line];
      const said = line.replace(QUOTED, '').replace(/[\w$]+\s*:/g, '').replace(/[^\w$]/g, '');
      return said === '' ? [] : [line.replace(QUOTED, SHOWN).replaceAll(UNANSWERED, SHOWN)];
    })
    .join('\n');
}
