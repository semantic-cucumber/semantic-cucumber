export interface Margins {
  readonly first: string;
  readonly next: string;
  readonly width: number;
}

/** A text cut between words to the width of the terminal, its first line after `first`, the others after `next`. */
export function wrappedLines(text: string, { first, next, width }: Margins): string[] {
  const lines: string[] = [];
  let line = first;
  let lineHasWord = false;
  for (const word of text.split(/\s+/).filter((part) => part !== '')) {
    if (lineHasWord && line.length + 1 + word.length > width) {
      lines.push(line);
      line = next;
      lineHasWord = false;
    }
    line = lineHasWord ? `${line} ${word}` : line + word;
    lineHasWord = true;
  }
  lines.push(line);
  return lines;
}
