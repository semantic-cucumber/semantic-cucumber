import { ACCESSIBLE_TEXT_SOURCE } from '@semantic-cucumber/replay/internal';

/**
 * The accessible name of an element, as source run in the page: `aria-labelledby`, whose ids are looked up in the root
 * the element stands in (a shadow root included) then in the document, else `aria-label`, else what `own` gives, else
 * its `title`, the order of the browser's own name. Called `(element, own)`, `own` being the name the element takes
 * from its markup: its labels, or a fieldset's legend. Every text is the one the browser gives a name
 * (`ACCESSIBLE_TEXT_SOURCE`), its white space collapsed, so that a reading names an element as `getByRole` finds it.
 */
export const ACCESSIBLE_NAME_SOURCE =
  '(element, own) => { ' +
  `const text = (${ACCESSIBLE_TEXT_SOURCE}); ` +
  "const collapsed = (value) => (value || '').replace(/\\s+/g, ' ').trim(); " +
  'const page = element.ownerDocument || document; ' +
  "const root = typeof element.getRootNode === 'function' ? element.getRootNode() : page; " +
  "const byId = (id) => (root && typeof root.getElementById === 'function' ? root.getElementById(id) : null) || page.getElementById(id); " +
  "const labelledBy = (element.getAttribute('aria-labelledby') || '').split(/\\s+/).filter(Boolean).map(byId).filter(Boolean).map(text).filter(Boolean).join(' '); " +
  "return labelledBy || collapsed(element.getAttribute('aria-label')) || collapsed(own(element)) || collapsed(element.getAttribute('title')); }";

/** What a box or a radio is named by after its ARIA attributes: its label elements, else its own text. */
export const LABELS_OR_TEXT_SOURCE =
  '(element) => { ' +
  `const text = (${ACCESSIBLE_TEXT_SOURCE}); ` +
  "const labels = element.labels ? Array.from(new Set(Array.from(element.labels))).map(text).filter(Boolean).join(' ') : ''; " +
  'return labels || text(element); }';
