/**
 * Whether an element is a password field. A browser reports its type in lower case, a DOM without one (happy-dom) as
 * written: lowered, both read alike.
 */
export const IS_PASSWORD_SOURCE = "(element) => !!element && typeof element.type === 'string' && element.type.toLowerCase() === 'password'";

/**
 * Whether a fill on this element types into a password field. Playwright fills the element itself when it is a field,
 * else the control of the label around it: the type that counts is that control's, not the label's. The only field of
 * any other wrapper is held as filled too, so that a fill the browser then refuses still keeps its text concealed.
 */
export const FILLS_PASSWORD_SOURCE =
  '(element) => { ' +
  `const isPassword = (${IS_PASSWORD_SOURCE}); ` +
  'if (!element) return false; ' +
  "const tag = String(element.tagName || '').toUpperCase(); " +
  "if (tag === 'INPUT' || tag === 'TEXTAREA') return isPassword(element); " +
  "const label = typeof element.closest === 'function' ? element.closest('label') : null; " +
  'if (label && label.control) return isPassword(label.control); ' +
  "const fields = typeof element.querySelectorAll === 'function' ? element.querySelectorAll('input, textarea') : []; " +
  'return fields.length === 1 && isPassword(fields[0]); }';
