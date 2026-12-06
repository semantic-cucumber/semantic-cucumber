import { SERVER_PAGE_MARK, withPageMark } from '../../../src/report/shell/served/served-page';
import { withServedScriptsInlined } from '../../report/shell/served/served-scripts-inlined';

/**
 * The page as the server answers it at that address: over http it bears the server's mark, as a file it is left as
 * written; its dictionary comes with it, as the server answers it apart.
 */
export function asServedAt(address: string, html: string): string {
  return withServedScriptsInlined(/^https?:/.test(address) ? withPageMark(html, SERVER_PAGE_MARK) : html);
}
