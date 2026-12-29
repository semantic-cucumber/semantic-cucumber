/**
 * The text an element gives to an accessible name, as the source of a function run in the page: what the browser
 * hands assistive technologies, which Playwright's `getByRole` matches. `textContent` would keep what the page hides
 * (a part set to `display: none`, an icon marked `aria-hidden`) and the line breaks of a template; `innerText` would
 * still keep the icon, `aria-hidden` changing nothing to rendering. The element asked for is read even when hidden,
 * as `aria-labelledby` may point at a hidden element; only what it holds is left out when hidden. A box that is not
 * inline, or a line break, parts words, as Playwright's own computation does. A text under `visibility: hidden` is
 * left out but a visible child of it is kept, as the browser keeps it. Never changes the page, which the replay and
 * the application observe.
 */
export const ACCESSIBLE_TEXT_SOURCE =
  'function (root, skipped) { ' +
  'var view = root && root.ownerDocument ? root.ownerDocument.defaultView : null; ' +
  "var styleOf = function (element) { return view && typeof view.getComputedStyle === 'function' ? view.getComputedStyle(element) : null; }; " +
  'var parts = []; ' +
  'var walk = function (node) { ' +
  'if (node.nodeType === 3) { ' +
  "var holder = node.parentElement && node.parentElement !== root ? styleOf(node.parentElement) : null; if (holder === null || holder.visibility !== 'hidden') parts.push(node.nodeValue || ''); return; } " +
  'if (node.nodeType !== 1 || node === skipped) return; ' +
  'var style = styleOf(node); ' +
  "var display = (style && style.display) || 'inline'; " +
  "if (node !== root && ((node.getAttribute('aria-hidden') || '').toLowerCase() === 'true' || display === 'none')) return; " +
  "var parted = node !== root && (display !== 'inline' || node.nodeName === 'BR'); " +
  "if (parted) parts.push(' '); " +
  'for (var child = node.firstChild; child; child = child.nextSibling) walk(child); ' +
  "if (parted) parts.push(' '); }; " +
  'if (root) walk(root); ' +
  "return parts.join('').replace(/[\\u200b\\u00ad]/g, '').replace(/\\s+/g, ' ').trim(); }";
