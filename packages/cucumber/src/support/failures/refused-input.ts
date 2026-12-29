const NAME = 'RefusedInput';

/** What the user gave — an option, the configuration, a file — cannot be used: the message tells what to change. */
export class RefusedInput extends Error {
  override readonly name = NAME;
}

/** Told by its name: the formatter Cucumber loads is bundled apart from the command, with its own copy of the class. */
export function isRefusedInput(error: unknown): error is Error {
  return error instanceof Error && error.name === NAME;
}

/** A file expected to hold JSON holds something else. */
export class NotJson extends RefusedInput {
  constructor(readonly file: string) {
    super(`${file} is not valid JSON.`);
  }
}

export function parsedJson(content: string, file: string): unknown {
  try {
    // An editor may save the file with a byte order mark, which JSON refuses.
    return JSON.parse(content.replace(/^\uFEFF/, ''));
  } catch {
    throw new NotJson(file);
  }
}
