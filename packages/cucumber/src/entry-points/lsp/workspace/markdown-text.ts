const LINE_BREAKS = /[\r\n]+/g;
const MARKDOWN_SYNTAX = /[\\`*_[\]()<>#|!~&]/g;

// A value written in the project must form no link: the editor runs the command a link names. Only what opens Markdown
// syntax is escaped, so that a path still reads as written in an editor that shows the Markdown as it is.
export function markdownText(value: string): string {
  return onOneLine(value).replace(MARKDOWN_SYNTAX, '\\$&');
}

// A backslash escapes nothing in a code span: only a fence longer than any run of backquotes keeps the value inside.
export function markdownCode(value: string): string {
  const shown = onOneLine(value);
  const fence = '`'.repeat(longestBackquoteRun(shown) + 1);
  const padding = shown.startsWith('`') || shown.endsWith('`') ? ' ' : '';
  return `${fence}${padding}${shown}${padding}${fence}`;
}

function onOneLine(value: string): string {
  return value.replace(LINE_BREAKS, ' ');
}

function longestBackquoteRun(value: string): number {
  return Math.max(0, ...(value.match(/`+/g) ?? []).map((run) => run.length));
}
