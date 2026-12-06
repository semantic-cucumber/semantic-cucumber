/**
 * Whether an element is disabled, as the source of a function run in the page: the action inventory, a button's reading
 * and a refusal by a disabled target all read it, so that the report and the steps never disagree on one button.
 * `:disabled` rather than the `disabled` property, which misses a control in a disabled fieldset and which a link
 * lacks; and the attribute disables only form controls, as Playwright reads it before refusing a click. `aria-disabled`
 * disables the element and what it holds, so the nearest element up the tree that says `true` or `false`, whatever its
 * case, decides, a shadow root's host included: Playwright refuses a click on a button inside a group marked so, and a
 * reading that called it enabled would contradict the gesture that fails.
 */
export const DISABLED_SOURCE =
  'function (element) { ' +
  "if (element.matches(':disabled')) return true; " +
  'for (var node = element; node; ) { ' +
  "var marked = ((node.getAttribute && node.getAttribute('aria-disabled')) || '').toLowerCase(); " +
  "if (marked === 'true') return true; " +
  "if (marked === 'false') return false; " +
  "var root = typeof node.getRootNode === 'function' ? node.getRootNode() : null; " +
  'node = node.parentElement || (root && root !== node && root.host) || null; } ' +
  'return false; }';
