const NAME = 'ReportFailed';

/** The library failed to write the report of a run, inside Cucumber: its own fault, not the suite's. */
export class ReportFailed extends Error {
  override readonly name = NAME;

  constructor(cause: unknown) {
    super('The report of the run could not be written.', { cause });
  }
}

export function asReportWork<Outcome>(work: () => Outcome): Outcome {
  try {
    return work();
  } catch (error) {
    throw new ReportFailed(error);
  }
}

/** Told by its name: the formatter Cucumber loads is bundled apart from the command, with its own copy of the class. */
export function isReportFailed(error: unknown): error is Error {
  return error instanceof Error && error.name === NAME;
}
