const RENAMED_HEADS: Readonly<Record<string, string>> = {
  'Given.ActorIs': 'Given.Actor',
  'Given.ActorProperty': 'Given.ActorHasProperty',
  'Given.State': 'Given.Fact',
  'Then.AccessDenied': 'Then.UI.AccessDenied',
  'Then.BusinessRefusal': 'Then.UI.BusinessRefusal',
};

// By text and not by the syntax tree: the analysis reads step files as text, so a head quoted in a test source or a
// comment has to follow as well, and no other meaning of these spellings exists.
// A head quoted after a line break of a string (`\nGiven.State`) follows a letter, and is still a head. One written
// on two lines (`Given\n  .State(`) is a head too.
const HEAD = new RegExp(String.raw`(?:\b|(?<=\\[nrt]))(?:${Object.keys(RENAMED_HEADS).map((head) => head.replace('.', String.raw`\s*\.`)).join('|')})\b`, 'g');

export interface RenamedHeads {
  readonly content: string;
  readonly renamed: number;
}

/** Writes the renamed step heads of a source under their new names. */
export function renameStepHeads(source: string): RenamedHeads {
  let renamed = 0;
  const content = source.replace(HEAD, (head) => {
    renamed += 1;
    return RENAMED_HEADS[head.replace(/\s/g, '')] ?? head;
  });
  return { content, renamed };
}
