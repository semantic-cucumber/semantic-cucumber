import { CONCEALED_VALUE, DISABLED_SOURCE, IS_PASSWORD_SOURCE } from '@semantic-cucumber/replay/internal';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { plainCss } from '../../../vocabulary/plain-css';

/** An `aria-errormessage` or `aria-describedby` none of whose ids is in the page. */
export interface DanglingLink {
  readonly attribute: 'aria-errormessage' | 'aria-describedby';
  readonly ids: string;
}

/**
 * What a `UI.components.textbox` reads: `error` is null when nothing links a message to the field. `danglingLink` is there only
 * then, when the field links one by an attribute whose ids are none in the page.
 */
export interface TextboxReading {
  readonly value: string;
  readonly invalid: boolean;
  readonly error: string | null;
  readonly enabled: boolean;
  readonly danglingLink?: DanglingLink;
}

/** The CSS of the error a textbox declares: the reading runs in the page, where only CSS resolves. */
export function declaredErrorCss(error: Adapters.SerializedLocator | undefined): string | undefined {
  if (error === undefined) return undefined;
  const css = error.within === undefined ? plainCss(error) : undefined;
  if (css === undefined) {
    throw new Error('UI.components.textbox: its error is designated by UI.by.css(…) or UI.by.testId(…), which the page resolves when it reads the field.');
  }
  return css;
}

/**
 * The reading of a textbox, as source run in the page. `aria-invalid` holds the field in error whatever value it
 * carries but "false" or none, in any case: ARIA names the kind of error by it (`spelling`, `grammar`), and the
 * browser's accessibility tree and Playwright both read it so (Playwright
 * alone holds a padded " false " in error). A browser that does not know `:user-invalid` makes
 * `matches` throw: the field is then held invalid by `aria-invalid` alone, rather than by `:invalid`, which holds an
 * empty required field invalid before anyone typed in it and would pass a check of a refusal that never happened.
 * Both links are read only while the field is invalid, as ARIA reads them: `aria-describedby` often designates a hint
 * as well. Their ids are looked up in the root the field stands in, a shadow root included, then in the document.
 * A declared error that is not in the page reads empty, told apart from a field that links no message.
 * A password is concealed here, in the page, so that no reading carries it: the report, the views and a failed check's
 * message all start from the reading. Concealed by the type the page shows, a password the page shows in clear reads
 * in clear, as the user then sees it.
 */
export function textboxReadingSource(errorCss: string | undefined): string {
  return (
    '(element) => { ' +
    'let userInvalid = false; try { userInvalid = element.matches(\':user-invalid\'); } catch (unsupported) { userInvalid = false; } ' +
    "const marked = (element.getAttribute('aria-invalid') || '').trim().toLowerCase(); " +
    "const invalid = (marked !== '' && marked !== 'false') || userInvalid; " +
    'const page = element.ownerDocument || document; ' +
    "const root = typeof element.getRootNode === 'function' ? element.getRootNode() : page; " +
    "const byId = (id) => (root && typeof root.getElementById === 'function' ? root.getElementById(id) : null) || page.getElementById(id); " +
    'let danglingLink = null; ' +
    'const linked = (attribute) => { const ids = invalid ? element.getAttribute(attribute) : null; if (!ids) return null; ' +
    "const found = ids.split(/\\s+/).filter(Boolean).map(byId).filter(Boolean); " +
    'if (found.length === 0) { danglingLink = danglingLink || { attribute, ids }; return null; } ' +
    "return found.map((node) => (node.textContent || '').trim()).join(' '); }; " +
    `const declared = ${JSON.stringify(errorCss ?? null)}; ` +
    "const declaredText = () => { const node = page.querySelector(declared); return node ? (node.textContent || '').trim() : ''; }; " +
    "const error = linked('aria-errormessage') ?? linked('aria-describedby') ?? (declared === null ? null : declaredText()); " +
    "const typed = element.value !== undefined ? String(element.value) : (element.textContent || '').trim(); " +
    `const value = (${IS_PASSWORD_SOURCE})(element) && typed !== '' ? ${JSON.stringify(CONCEALED_VALUE)} : typed; ` +
    `const reading = { value, invalid, error, enabled: !(${DISABLED_SOURCE})(element) }; ` +
    'if (error === null && danglingLink !== null) reading.danglingLink = danglingLink; ' +
    'return reading; }'
  );
}
