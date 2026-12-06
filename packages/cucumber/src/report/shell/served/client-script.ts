/// <reference path="./report-client-bundle.d.ts" />
import REPORT_CLIENT_BUNDLE from 'virtual:report-client-bundle';

/**
 * A script written into the page: its `</script` would end it early, and an entity inside it (`&quot;`, or `&gt` with
 * no semicolon) is decoded by happy-dom, which the tests render in, never by a browser. Spelled `\u0026`, it
 * reads the same in a string, a pattern or a comment: the only places the script writes `&` against a letter, since
 * its operators keep their spaces (build/report-client-text.ts).
 */
export function inlinedScript(script: string): string {
  return script.replace(/<\/(script)/gi, '<\\/$1').replace(/&(?=[a-zA-Z#])/g, '\\u0026');
}

/** The components' script of the report of a run, which takes over each of its screens the page marks (`data-screen`). */
export function clientScript(): string {
  return `<script>${inlinedScript(REPORT_CLIENT_BUNDLE)}</script>`;
}
