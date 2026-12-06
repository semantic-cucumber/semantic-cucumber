import RRWEB_BUNDLE from 'virtual:rrweb-snapshot-bundle';
import { INVENTORY_SOURCE } from './action-inventory';
import { SCREEN_FACTS_SOURCE } from './screen-facts';
import { ELEMENT_BOX_SOURCE } from './element-box';
import { MARK_OPEN_POPOVERS_SOURCE } from './open-popovers';
import { FILLS_PASSWORD_SOURCE } from './password-field';

/** What stands for a password, in a snapshot as in the gesture that typed it: dots, of a length that tells nothing. */
export const CONCEALED_VALUE = '••••••••';

/** The global the agent installs in the page. */
const AGENT_GLOBAL = '__semanticReplay';

/** Marks, just before an outcome keyframe, the elements the assertion read. Removed before the snapshot. */
export const HIGHLIGHT_ATTRIBUTE = 'data-semantic-replay-highlight';

/** Marks, just before a drag's keyframe, where it drops: the tool hands the agent one element at a time. */
export const DESTINATION_ATTRIBUTE = 'data-semantic-replay-destination';
/** Marks the element a click acts on when it lands elsewhere, the label of a hidden radio or a star beside it. */
export const ACTS_ON_ATTRIBUTE = 'data-semantic-replay-acts-on';

// More would be a list, not a highlight: the eye needs a few boxes, not a wall of them.
const MAX_HIGHLIGHTS = 20;

// Plain strings, never transpiled functions: a bundler would rewrite a function's body (tsx adds
// `__name` helpers) with names that do not exist in the page.
const AGENT = `
var rr = window.rrwebSnapshot;
var mirror = rr.createMirror();
var elementBox = (${ELEMENT_BOX_SOURCE});
function located(element) {
  var found = { box: elementBox(element) };
  var nodeId = mirror.getId(element);
  if (nodeId > 0) found.nodeId = nodeId;
  return found;
}
// rrweb serializes a <style> through the CSSOM, which drops a shorthand holding a var() that later
// longhands override ("mask-image: ;"): the authored text is kept instead, unless scripts changed the
// sheet since (insertRule), which only the CSSOM knows.
function authoredText(style) {
  var text = style.textContent;
  if (!text || !text.trim() || !style.sheet || typeof CSSStyleSheet !== 'function') return null;
  try {
    var parsed = new CSSStyleSheet();
    parsed.replaceSync(text);
    return parsed.cssRules.length === style.sheet.cssRules.length ? text : null;
  } catch (error) {
    return null;
  }
}
function keepAuthoredStyles() {
  Array.prototype.forEach.call(document.querySelectorAll('style'), function (style) {
    var element = mirror.getMeta(style);
    var textNode = style.childNodes.length === 1 ? mirror.getMeta(style.firstChild) : null;
    var inlined = element && element.attributes && typeof element.attributes._cssText === 'string';
    var inText = textNode && textNode.isStyle;
    if (!inlined && !inText) return;
    var text = authoredText(style);
    if (text === null) return;
    if (inlined) element.attributes._cssText = text;
    if (inText) textNode.textContent = text;
  });
}
// rrweb drops a linked sheet's address once it inlined it: kept, it lets the capture link the file the
// tool received instead (linkServedStylesheets).
function keepStylesheetAddresses() {
  Array.prototype.forEach.call(document.querySelectorAll('link[rel~="stylesheet"][href]'), function (link) {
    var serialized = mirror.getMeta(link);
    if (!serialized || !serialized.attributes || typeof serialized.attributes._cssText !== 'string') return;
    serialized.attributes.rel = 'stylesheet';
    serialized.attributes.href = link.href;
  });
}
// As Playwright sees it: laid out, not hidden by style. Transparency does not hide from a click.
function visible(element) {
  var box = element.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return false;
  return typeof element.checkVisibility === 'function' ? element.checkVisibility({ visibilityProperty: true }) : true;
}
var inventory = (${INVENTORY_SOURCE});
var screenFacts = (${SCREEN_FACTS_SOURCE});
var markOpenPopovers = (${MARK_OPEN_POPOVERS_SOURCE});
var fillsPassword = (${FILLS_PASSWORD_SOURCE});
window.${AGENT_GLOBAL} = {
  capture: function (target, containers, targets, byFocus, scopes) {
    var destination = document.querySelector('[${DESTINATION_ATTRIBUTE}]');
    if (destination) destination.removeAttribute('${DESTINATION_ATTRIBUTE}');
    var actsOn = document.querySelector('[${ACTS_ON_ATTRIBUTE}]');
    if (actsOn) actsOn.removeAttribute('${ACTS_ON_ATTRIBUTE}');
    var marked = Array.prototype.slice.call(document.querySelectorAll('[${HIGHLIGHT_ATTRIBUTE}]'));
    var matchedMarks = marked.map(function (element) { return element.getAttribute('${HIGHLIGHT_ATTRIBUTE}') === 'matched'; });
    marked.forEach(function (element) { element.removeAttribute('${HIGHLIGHT_ATTRIBUTE}'); });
    var snapshot = rr.snapshot(document, { mirror: mirror, inlineStylesheet: true, inlineImages: false, recordCanvas: false, maskAllInputs: false, maskInputFn: function () { return '${CONCEALED_VALUE}'; } });
    keepAuthoredStyles();
    keepStylesheetAddresses();
    markOpenPopovers(document, mirror);
    var capture = {
      url: location.href,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      scroll: { x: window.scrollX, y: window.scrollY },
      snapshot: snapshot
    };
    if (target) capture.target = located(target);
    if (fillsPassword(target)) capture.concealsValue = true;
    var screen = {};
    try { screen = screenFacts(document, visible, scopes); } catch (error) { /* the screen then tells neither its roots nor its shadow roots */ }
    try { capture.interactives = inventory(document, visible, located, actsOn || target || null, containers, targets, byFocus ? document.activeElement : null, actsOn ? target : null, scopes, screen); } catch (error) { /* a replay without its inventory still plays */ }
    if (capture.interactives) capture.screen = screen;
    if (destination) capture.destination = located(destination);
    if (marked.length > 0) {
      capture.highlights = marked.map(function (element, index) {
        var highlight = located(element);
        highlight.matched = matchedMarks[index];
        return highlight;
      });
    }
    return capture;
  }
};`;

export interface NotedSelectors {
  readonly containers?: readonly string[];
  readonly targets?: readonly string[];
  readonly scopes?: readonly string[];
}

/**
 * Captures the page (and the target element, if any), or `null` when the agent is not installed yet. Given containers,
 * the inventory tells each element which of them it stands in, given targets, which of them select it, and given
 * scope roots, how far up each one holding it stands. By focus, the inventory marks the element that has the focus as
 * the one acted on: that of a key press, which has no target.
 */
export function captureSourceOf({ containers = [], targets = [], scopes = [] }: NotedSelectors = {}, byFocus = false): string {
  return `(target) => window.${AGENT_GLOBAL} ? window.${AGENT_GLOBAL}.capture(target || null, ${notedOrNone(containers)}, ${notedOrNone(targets)}, ${byFocus}, ${notedOrNone(scopes)}) : null`;
}

function notedOrNone(selectors: readonly string[]): string {
  return selectors.length === 0 ? 'undefined' : JSON.stringify(selectors);
}

/** Marks a drag's destination; the next capture locates it and removes the mark. */
export const MARK_DESTINATION_SOURCE = `(element) => { element.setAttribute('${DESTINATION_ATTRIBUTE}', ''); }`;

/** Marks the element a click acts on; the next capture hands it to the inventory as the one acted on, and removes the mark. */
export const MARK_ACTS_ON_SOURCE = `(element) => { element.setAttribute('${ACTS_ON_ATTRIBUTE}', ''); }`;

/**
 * Marks the elements whose projection equals one of `items` (all of them without items). The
 * comparison is on the serialized projection: the items came from the very same `data` function.
 */
export function markSource(dataSource: string, items: readonly unknown[] | undefined): string {
  const wanted = items === undefined ? 'null' : JSON.stringify(items.map((item) => JSON.stringify(item)));
  return `(elements) => {
  var project = new Function('return (' + ${JSON.stringify(dataSource)} + ')')();
  var wanted = ${wanted};
  var marked = 0;
  for (var i = 0; i < elements.length && marked < ${MAX_HIGHLIGHTS}; i++) {
    var keep = true;
    if (wanted !== null) {
      try { keep = wanted.indexOf(JSON.stringify(project(elements[i]))) >= 0; } catch (e) { keep = false; }
    }
    if (keep) { elements[i].setAttribute('${HIGHLIGHT_ATTRIBUTE}', wanted === null ? 'read' : 'matched'); marked++; }
  }
  return marked;
}`;
}

/**
 * Installs the agent on the current document, once. Injected lazily, right before capturing, rather
 * than before the app loads: a one-shot snapshot needs nothing earlier, and not every tool can run a
 * script before the page's own (Selenium cannot).
 */
export function installSource(rrwebBundle: string): string {
  // The UMD bundle attaches `rrwebSnapshot` to `this` only when no module system is visible, hence
  // the shadowed `exports`/`module`/`define` and the explicit `window` receiver.
  return `() => {
  if (window.${AGENT_GLOBAL}) return;
  (function () { var exports, module, define; ${rrwebBundle}
  }).call(window);
  ${AGENT}
}`;
}

/** The browser build of rrweb-snapshot, inlined at build time. */
export function rrwebBundle(): string {
  return RRWEB_BUNDLE;
}
