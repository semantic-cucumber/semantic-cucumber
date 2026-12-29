const NAME = 'UnreadableFeature';

export interface GherkinProblem {
  readonly file: string;
  readonly line?: number;
  readonly reason: string;
}

/** A feature the Gherkin parser refuses: the project's fault, wherever it is read. */
export class UnreadableFeature extends Error {
  override readonly name = NAME;

  constructor(readonly problems: readonly GherkinProblem[]) {
    super(problems.map(({ file, line, reason }) => `${file}${line === undefined ? '' : `:${line}`} ${reason}`).join('\n'));
  }
}

/** Told by its name: the formatter Cucumber loads may come from another copy of the library than the command. */
export function isUnreadableFeature(error: unknown): error is UnreadableFeature {
  return error instanceof Error && error.name === NAME;
}

/** What the parser throws holds one error, or all those it met. */
export function unreadableFeatureOf(file: string, thrown: unknown): UnreadableFeature {
  const { errors } = (thrown ?? {}) as { readonly errors?: readonly unknown[] };
  return new UnreadableFeature((errors ?? [thrown]).map((error) => gherkinProblem(file, error)));
}

export function gherkinProblem(file: string, error: unknown): GherkinProblem {
  const { message, location } = (error ?? {}) as { readonly message?: string; readonly location?: { readonly line?: number } };
  // The parser writes the place at the head of its message, which the file and the line already say.
  return { file, ...(location?.line === undefined ? {} : { line: location.line }), reason: (message ?? String(error)).replace(/^\(\d+:\d+\): /, '') };
}
