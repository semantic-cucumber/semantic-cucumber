import { inlinedScript } from '../../../../src/report/shell/served/client-script';
import { servedApartAt } from '../../../../src/report/shell/served/served-apart';

/**
 * A page of the server with the scripts it loads apart written in, its dictionary and the components' script, as the
 * server would answer their addresses: happy-dom, which the tests read a page in, has no server behind it to ask.
 */
export function withServedScriptsInlined(html: string): string {
  return html.replace(/<script src="([^"]+)"><\/script>/g, (whole, address: string) => {
    const served = servedApartAt(address);
    return served === undefined ? whole : `<script>${inlinedScript(served.body)}</script>`;
  });
}
