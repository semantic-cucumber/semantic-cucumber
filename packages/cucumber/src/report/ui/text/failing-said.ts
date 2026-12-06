import type { FailingStatus } from '../../../model/judgements/project/run/run-failure';
import { catalogText, listed, type Listed } from '../../../support/view-text';

/**
 * The scenarios failing a run, said by what each is: "3 failing, 5 undefined". A project's own page names them so;
 * the pages that tell of several projects said "8 failing" of the same run.
 */
export function failingSaid(byStatus: readonly FailingStatus[]): Listed {
  return listed(byStatus.map(({ status, count }) => catalogText(status === 'failed' ? 'run.failing.failed' : `home.run.${status}`, { count })), 'comma');
}
