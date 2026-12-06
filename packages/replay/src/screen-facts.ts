import { ACTION_SELECTOR } from './action-inventory';

/**
 * What a screen tells beside its inventory: the roots of the declared scopes it holds, and the actions it shows in
 * open shadow roots, which the inventory does not list. `(root, visible, scopes)`.
 *
 * A plain string, never a transpiled function: it runs in the page, where a bundler's helpers do not exist.
 */
export const SCREEN_FACTS_SOURCE = `function (root, visible, scopes) {
  var SELECTOR = '${ACTION_SELECTOR}';
  // A selector the page cannot read finds no root: said present, it would hide a scope written wrong.
  function held(selector) {
    try { return root.querySelector(selector) !== null; } catch (error) { return false; }
  }
  // Hidden as the inventory holds an element hidden, the hosts above its shadow root included.
  function hidden(element) {
    for (var node = element; node; node = node.parentElement || (node.getRootNode && node.getRootNode().host) || null) {
      if (node.getAttribute && (node.getAttribute('aria-hidden') === 'true' || node.hasAttribute('inert'))) return true;
    }
    return false;
  }
  function shadowRootsIn(tree) {
    return Array.prototype.filter.call(tree.querySelectorAll('*'), function (element) { return element.shadowRoot; }).map(function (host) { return host.shadowRoot; });
  }
  function actionsIn(shadow) {
    var own = Array.prototype.filter.call(shadow.querySelectorAll(SELECTOR), function (element) { return !hidden(element) && visible(element); }).length;
    return shadowRootsIn(shadow).reduce(function (count, inner) { return count + actionsIn(inner); }, own);
  }
  var inShadow = shadowRootsIn(root).reduce(function (count, shadow) { return count + actionsIn(shadow); }, 0);
  var facts = { scopeRoots: (scopes || []).filter(held) };
  if (inShadow > 0) facts.inShadow = inShadow;
  return facts;
}`;
