/**
 * The mark of a page exported for Pages: served over https like the server's own, it has no server
 * behind it — what talks to one stays silent there.
 */
export const STATIC_SITE_MARK = '<meta name="semantic-cucumber" content="static">';

/**
 * The mark the server puts on every page it answers. Any web server answers over http, so the protocol cannot tell
 * the server's pages from a report file served by another one, which has none of the server's routes.
 */
export const SERVER_PAGE_MARK = '<meta name="semantic-cucumber" content="served">';

/** Whether the page has the server behind it, as an ES5 expression for the pages' own scripts. */
export const SERVED_BY_SERVER = "(document.querySelector('meta[name=semantic-cucumber][content=served]')!==null)";

/**
 * The page with that mark at the top of its head. A page without one gets it after its doctype, where the parser
 * opens the head: put before the doctype, the mark would be dropped.
 */
export function withPageMark(html: string, mark: string): string {
  if (html.includes('<head>')) return html.replace('<head>', `<head>${mark}`);
  const doctype = /^<!doctype html>/i.exec(html);
  return doctype === null ? `${mark}${html}` : `${doctype[0]}${mark}${html.slice(doctype[0].length)}`;
}
