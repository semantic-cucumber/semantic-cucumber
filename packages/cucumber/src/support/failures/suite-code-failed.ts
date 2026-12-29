import { isReportFailed } from './report-failed';

/** The suite's own code threw as Cucumber loaded or played it: the project's fault, whatever the error. */
export class SuiteCodeFailed extends Error {
  constructor(thrown: unknown) {
    super(thrown instanceof Error ? thrown.message : String(thrown), thrown instanceof Error && thrown.cause !== undefined ? { cause: thrown.cause } : {});
  }
}

export async function asSuiteCode<Outcome>(play: () => Promise<Outcome>): Promise<Outcome> {
  try {
    return await play();
  } catch (error) {
    throw isReportFailed(error) ? error : new SuiteCodeFailed(error);
  }
}
