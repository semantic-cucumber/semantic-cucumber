import { DISABLED_SOURCE } from './disablement';

/** Beyond that, a page is a data dump, not a screen: the inventory keeps its first elements only. */
export const MAX_INTERACTIVES = 400;

/** Beyond that, a name is a text: the inventory keeps its beginning, closed by an ellipsis. */
export const MAX_NAME_LENGTH = 80;

// Four characters of a block's fingerprint keep two blocks of one depth from colliding, which would make one action of
// two: two characters collided on a real front.
const PARTINGS_SOURCE = `
  function ancestorsOf(element) {
    var ancestors = [];
    for (var ancestor = element.parentElement; ancestor && ancestor !== root.body; ancestor = ancestor.parentElement) ancestors.unshift(ancestor);
    return ancestors;
  }
  function shown(element) { return !hidden(element) && visible(element); }
  // An icon, a hidden submenu or the label beside a field are no data: only the visible text beside the action is.
  var blocksOfOneAction = new Map();
  function holdsOnlyItsAction(block) {
    if (blocksOfOneAction.has(block)) return blocksOfOneAction.get(block);
    var actions = Array.prototype.filter.call(block.querySelectorAll(SELECTOR), shown);
    var text = renderedText(block);
    var only = actions.length === 1 && (text === renderedText(actions[0]) || text === shortened(nameOf(actions[0])));
    blocksOfOneAction.set(block, only);
    return only;
  }
  function besides(block) {
    return Array.prototype.filter.call(block.parentElement.children, function (sibling) { return sibling !== block && sibling.tagName === block.tagName; });
  }
  function chainOf(ancestors) {
    return ancestors.map(function (block) {
      var own = signature(block);
      var rank = rankAmong(block, function (sibling) { return signature(sibling) === own; });
      return ('000' + fingerprint(own)).slice(-4) + (rank || '');
    }).join('.');
  }
  function noteParting(item, block, depth, holding, innermost) {
    var beside = besides(block);
    var own = signature(block);
    var alone = innermost && holdsOnlyItsAction(block);
    var amongEntries = alone && beside.every(holdsOnlyItsAction) && beside.some(function (sibling) { return holding.get(sibling) > 0; });
    var amongRows = !alone && beside.some(function (sibling) { return holding.get(sibling) > 0 && signature(sibling) === own && !holdsOnlyItsAction(sibling); });
    if (amongEntries) item.entry = true;
    else if (amongRows) (item.rows = item.rows || []).push(depth);
    else (item.cells = item.cells || []).push(depth);
  }
  function notePartings(items, elements) {
    var chains = elements.map(ancestorsOf);
    var places = new Map();
    items.forEach(function (item, index) {
      item.chain = chainOf(chains[index]);
      var place = item.role + '|' + (item.container || '') + '|' + item.structure;
      places.set(place, (places.get(place) || []).concat(index));
    });
    places.forEach(function (peers) {
      if (peers.length < 2) return;
      var holding = new Map();
      peers.forEach(function (index) { chains[index].forEach(function (block) { holding.set(block, (holding.get(block) || 0) + 1); }); });
      peers.forEach(function (index) {
        var chain = chains[index];
        for (var depth = chain.length - 1; depth >= 0; depth--) {
          var held = holding.get(chain[depth]);
          var heldAbove = depth > 0 ? holding.get(chain[depth - 1]) : peers.length;
          if (heldAbove > held) noteParting(items[index], chain[depth], depth, holding, held === 1);
        }
      });
    });
  }
`;

// Going from page to page is one command, the same list at another offset: the numbers of a pagination, neighbours
// in one list, are the values of one choice. A number with an icon is a counter on a command, the numbers of a table's
// cells are data, and the buttons of a toolbar (heading levels) are distinct commands: never pages.
const PAGES_SOURCE = `
  function maskedNumbers(text) { return text.replace(/\\p{Nd}+/gu, '#'); }
  var pageNumbers = [];
  var pageNames = new Map();
  function notePageNumbers(elements) {
    pageNumbers = elements.filter(function (element) {
      var role = roleOf(element);
      if (role !== 'link' && role !== 'button') return false;
      var name = shortened(nameOf(element));
      if (!/\\p{Nd}/u.test(name) || element.querySelector('i, svg, img') !== null || element.closest('[role="toolbar"], [role="menubar"]')) return false;
      pageNames.set(element, maskedNumbers(name));
      return true;
    });
  }
  function isCell(block) { return ['TD', 'TH'].indexOf(block.tagName) >= 0 || ['cell', 'gridcell'].indexOf(explicitRole(block)) >= 0; }
  function pagesOf(element) {
    if (pageNumbers.indexOf(element) < 0) return undefined;
    var own = pageNames.get(element);
    for (var block = element; block.parentElement && block.parentElement !== root.body; block = block.parentElement) {
      var list = block.parentElement;
      var held = pageNumbers.filter(function (other) { return pageNames.get(other) === own && list.contains(other); });
      if (held.length < 2) continue;
      var blocks = Array.prototype.filter.call(list.children, function (child) { return held.some(function (other) { return child.contains(other); }); });
      var eachOne = blocks.every(function (child) {
        return held.filter(function (other) { return child.contains(other); }).length === 1 && (held.indexOf(child) >= 0 || holdsOnlyItsAction(child));
      });
      return eachOne && !blocks.some(isCell) ? 'pages:' + chainOf(ancestorsOf(list).concat([list])) + ':' + own : undefined;
    }
    return undefined;
  }
`;

/** What the inventory lists: the elements a user acts on, by their tag or their ARIA role. */
export const ACTION_SELECTOR =
  'button, a[href], input:not([type="hidden"]), select, textarea, [contenteditable]:not([contenteditable="false"]), ' +
  '[role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="checkbox"], [role="radio"], ' +
  '[role="switch"], [role="option"], [role="combobox"], [role="textbox"]';

/**
 * Lists the action elements visible on the page: what the user could do at
 * that instant. `(root, visible, locate, target, containers, targets, focused, through, scopes, screen)` — `visible` and `locate` come from the agent, so
 * that the listing itself needs no layout and can be tried on plain objects.
 *
 * A plain string, never a transpiled function: it runs in the page, where a bundler's helpers do not
 * exist.
 */
export const INVENTORY_SOURCE = `function (root, visible, locate, target, containers, targets, focused, through, scopes, screen) {
  var SELECTOR = '${ACTION_SELECTOR}';
  var INPUT_ROLES = { checkbox: 'checkbox', radio: 'radio', submit: 'button', button: 'button', reset: 'button', image: 'button', range: 'slider', search: 'searchbox', number: 'spinbutton' };
  // A context worth naming the action by; a form, a region or a radiogroup is one only when it has a name, which a
  // radio group declared by its name is found by: without one, the action keeps the context around it.
  var CONTAINERS = ['dialog', 'alertdialog', 'tablist', 'menu', 'menubar', 'toolbar', 'navigation', 'listbox', 'tabpanel', 'grid', 'tree'];
  var NAMED_CONTAINERS = ['form', 'region', 'radiogroup'];
  var IMPLICIT_CONTAINERS = { DIALOG: 'dialog', NAV: 'navigation', FORM: 'form' };

  function collapse(text) { return (text || '').replace(/\\s+/g, ' ').trim(); }
  // What is rendered, as the accessible name counts it: a closed dropdown's hidden options are no part of it.
  function renderedText(element) { return collapse(typeof element.innerText === 'string' ? element.innerText : element.textContent); }
  function shortened(text) { return text.length > ${MAX_NAME_LENGTH} ? text.slice(0, ${MAX_NAME_LENGTH - 1}) + '…' : text; }
  function attribute(element, name) { var value = element.getAttribute(name); return value === null ? '' : collapse(value); }
  function explicitRole(element) { return attribute(element, 'role').split(' ')[0]; }
  function roleOf(element) {
    var explicit = explicitRole(element);
    if (explicit) return explicit;
    var tag = element.tagName;
    if (tag === 'BUTTON') return 'button';
    if (tag === 'A') return 'link';
    if (tag === 'SELECT') return element.hasAttribute('multiple') ? 'listbox' : 'combobox';
    if (tag === 'INPUT') return INPUT_ROLES[(element.getAttribute('type') || 'text').toLowerCase()] || 'textbox';
    return 'textbox';
  }
  function labelledBy(element) {
    var ids = attribute(element, 'aria-labelledby');
    if (!ids) return '';
    return collapse(ids.split(' ').map(function (id) {
      var label = root.getElementById(id);
      return label ? renderedText(label) : '';
    }).join(' '));
  }
  function fieldLabel(element) {
    var id = element.getAttribute('id');
    var forIt = id ? root.querySelector('label[for="' + id.replace(/"/g, '\\\\"') + '"]') : null;
    if (forIt) return renderedText(forIt);
    var wrapping = element.closest('label');
    return wrapping ? renderedText(wrapping) : '';
  }
  function nameOf(element) {
    var name = labelledBy(element) || attribute(element, 'aria-label');
    if (name) return name;
    var tag = element.tagName;
    var type = (element.getAttribute('type') || '').toLowerCase();
    if (tag === 'IMG') return attribute(element, 'alt') || attribute(element, 'title');
    if (tag === 'INPUT' && type === 'image') return fieldLabel(element) || attribute(element, 'alt') || attribute(element, 'title');
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
      if (type === 'submit' || type === 'button' || type === 'reset') return attribute(element, 'value');
      return fieldLabel(element) || attribute(element, 'placeholder') || attribute(element, 'title');
    }
    var image = element.querySelector('img[alt]');
    return renderedText(element) || (image ? attribute(image, 'alt') : '') || attribute(element, 'title');
  }
  // A fieldset is named by its legend, as a radio group declared by its name finds it.
  function legendOf(element) {
    if (element.tagName !== 'FIELDSET') return '';
    for (var i = 0; i < element.children.length; i++) if (element.children[i].tagName === 'LEGEND') return renderedText(element.children[i]);
    return '';
  }
  function containerOf(element) {
    for (var ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
      var role = explicitRole(ancestor) || IMPLICIT_CONTAINERS[ancestor.tagName] || '';
      var named = CONTAINERS.indexOf(role) >= 0;
      if (!named && NAMED_CONTAINERS.indexOf(role) < 0) continue;
      var name = labelledBy(ancestor) || attribute(ancestor, 'aria-label') || legendOf(ancestor);
      if (!named && !name) continue;
      return name ? role + ' « ' + shortened(name) + ' »' : role;
    }
    return undefined;
  }
  // Angular stamps its own state classes (ng-touched, ng-star-inserted), and an app marks the row it shows apart
  // (selected, is-active): copies of one row differ by them. Only states of display: is-8 or has-addons lay a column
  // out, and open or closed often say a status, which tell distinct blocks apart.
  var STATE_CLASSES = ['active', 'selected', 'current', 'expanded', 'collapsed', 'checked', 'disabled', 'focused', 'highlighted'];
  function stateClass(name) {
    var state = name.indexOf('is-') === 0 ? name.slice(3) : name;
    return name.indexOf('ng-') === 0 || STATE_CLASSES.indexOf(state) >= 0;
  }
  function signature(element) {
    var classes = (element.getAttribute('class') || '').split(/\\s+/).filter(function (name) { return name && !stateClass(name); }).sort();
    return element.tagName + '.' + classes.join('.') + '[' + explicitRole(element) + ']';
  }
  function step(element) { return element.tagName.toLowerCase() + (explicitRole(element) ? '[' + explicitRole(element) + ']' : ''); }
  function rankAmong(element, alike) {
    var parent = element.parentElement;
    if (!parent) return 0;
    var rank = 0;
    for (var i = 0; i < parent.children.length && parent.children[i] !== element; i++) if (alike(parent.children[i])) rank++;
    return rank;
  }
  function fingerprint(text) {
    var hash = 5381;
    for (var i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
    return (hash >>> 0).toString(36);
  }
  // The leaf's rank among its same-tag siblings keeps a row's « Edit » and « Delete » apart.
  function structureOf(element) {
    var path = step(element) + '#' + rankAmong(element, function (sibling) { return sibling.tagName === element.tagName; });
    for (var node = element.parentElement; node && node !== root.body; node = node.parentElement) path = step(node) + '>' + path;
    return fingerprint(path);
  }
  // A selector written for the driver's own engine throws here: said of every element, it concludes nothing,
  // where « outside » would make undeclared an action the driver does find in it.
  function standsIn(element, selector) {
    try { return element.closest(selector) !== null || controlledFrom(element, selector); } catch (error) { return true; }
  }
  // How many levels up each scope root holding the element stands: the nearest one owns it. A root the page cannot read
  // holds nothing, or it would take the whole screen from the scopes really declared.
  function scopeDepthsOf(element) {
    var depths = {};
    scopes.forEach(function (selector) {
      var scopeRoot;
      try { scopeRoot = element.closest(selector); } catch (error) { scopeRoot = null; }
      if (!scopeRoot) return;
      var depth = 0;
      for (var node = element; node !== scopeRoot; node = node.parentElement) depth++;
      depths[selector] = depth;
    });
    return depths;
  }
  // Unlike a container, a target that the page cannot parse selects nothing: said of every element, it would declare them all.
  function selects(element, selector) {
    try { return element.matches(selector); } catch (error) { return false; }
  }
  // A menu opens in a popup attached elsewhere in the document: its entries stand in the trigger that controls it.
  function controlledFrom(element, selector) {
    var popup = element.closest('[role="menu"]');
    var controller = popup ? controllerOf(popup) : null;
    return controller !== null && controller.matches(selector);
  }
  var controlledLists = [];
  var controllersOfLists = [];
  function controllerOf(list) {
    var known = controlledLists.indexOf(list);
    if (known >= 0) return controllersOfLists[known];
    var controller = list.id ? controllerSearched(list.id) : null;
    controlledLists.push(list);
    controllersOfLists.push(controller);
    return controller;
  }
  function controllerSearched(id) {
    var candidates = root.querySelectorAll('[aria-controls], [aria-owns]');
    for (var i = 0; i < candidates.length; i++) {
      var controlled = (attribute(candidates[i], 'aria-controls') + ' ' + attribute(candidates[i], 'aria-owns')).split(/\\s+/);
      if (controlled.indexOf(id) >= 0) return candidates[i];
    }
    return null;
  }
  // A dialog or a menu is rendered apart, outside the scope of the page that opens it: the page that declares it owns
  // what stands in it, and only its role, its name or the button that opened it tells which one it is.
  var OVERLAY_ROOTS = 'dialog, [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';
  function overlayOf(element) {
    var overlay = element.parentElement ? element.parentElement.closest(OVERLAY_ROOTS) : null;
    if (!overlay) return undefined;
    var found = { role: explicitRole(overlay) || 'dialog', name: labelledBy(overlay) || attribute(overlay, 'aria-label') };
    var trigger = controllerOf(overlay);
    if (trigger) {
      found.trigger = { role: roleOf(trigger), name: nameOf(trigger) };
      var testId = trigger.getAttribute('data-testid');
      if (testId) found.trigger.testId = testId;
    }
    return found;
  }
  // An overlay stacks the lists of every field at one place: where a list stands tells it apart only with its name,
  // and the field that opens it tells it apart for sure. A list with neither stays unknown, its options apart.
  var knownLists = [];
  var knownChoices = [];
  function choiceOf(option) {
    var list = option.closest('[role="listbox"]');
    if (!list) return undefined;
    var known = knownLists.indexOf(list);
    if (known >= 0) return knownChoices[known];
    var controller = controllerOf(list);
    var named = labelledBy(list) || attribute(list, 'aria-label');
    var choice = controller ? structureOf(controller) : named ? structureOf(list) : undefined;
    knownLists.push(list);
    knownChoices.push(choice);
    return choice;
  }
  // The radios of one group are the values of one choice, as the options of a list: the browser checks one of them at
  // a time. A group is told by the place of what holds its radios and by its name without its numbers: the groups of
  // repeated rows are named after their row (gift-1, gift-2), and stay the copies of one action.
  function radioGroupOf(radio) {
    var group = radio.closest('[role="radiogroup"]');
    if (group) return 'radiogroup:' + structureOf(group);
    var name = radio.tagName === 'INPUT' ? radio.getAttribute('name') : null;
    if (!name) return undefined;
    var peers = Array.prototype.filter.call(root.querySelectorAll('input[type="radio"]'), function (other) {
      return other.getAttribute('name') === name && other.form === radio.form;
    });
    var holder = radio.parentElement;
    while (holder && !peers.every(function (peer) { return holder.contains(peer); })) holder = holder.parentElement;
    return holder ? 'radios:' + structureOf(holder) + ':' + name.replace(/[0-9]+/g, '#') : undefined;
  }
  function hidden(element) { return element.closest('[aria-hidden="true"], [inert]') !== null; }
  var isDisabled = (${DISABLED_SOURCE});
  ${PARTINGS_SOURCE}
  ${PAGES_SOURCE}

  var onScreen = Array.prototype.slice.call(root.querySelectorAll(SELECTOR)).filter(function (element) {
    return !hidden(element) && visible(element);
  });
  if (screen && onScreen.length > ${MAX_INTERACTIVES}) screen.cut = true;
  var found = onScreen.slice(0, ${MAX_INTERACTIVES});
  // A control the page hides, acted on through what the user clicks (its label, a star beside it), is an action all
  // the same: listed where it stands in the page, boxed by what was clicked.
  var hiddenActedOn = Boolean(through && target && found.indexOf(target) < 0 && target.matches(SELECTOR) && !hidden(target));
  if (hiddenActedOn) {
    var at = found.length;
    for (var position = 0; position < found.length; position++) if (found[position].compareDocumentPosition(target) & 2) { at = position; break; }
    found.splice(at, 0, target);
  }
  notePageNumbers(found);
  var reached = target || (focused !== root.body && focused !== root.documentElement ? focused : null);
  var acted = -1;
  if (reached) found.forEach(function (element, index) { if (element === reached || element.contains(reached)) acted = index; });
  // Only a gesture's target falls back to the lone element it holds: a focused container takes the key itself.
  if (acted < 0 && target) {
    var inside = found.filter(function (element) { return target.contains(element); });
    if (inside.length === 1 && reaches(target, inside[0])) acted = found.indexOf(inside[0]);
  }
  // A gesture on what holds an action reaches it as the browser does: where the gesture falls, at the centre of its
  // target, on the action or on a label of it. A banner clicked far from its cross closes nothing.
  function labelOf(element) { return element.closest ? element.closest('label') : null; }
  function reaches(held, action) {
    var label = labelOf(held);
    if (label && label.control === action) return true;
    var hit = pointed(held);
    if (hit) { var hitLabel = labelOf(hit); return action.contains(hit) || Boolean(hitLabel && hitLabel.control === action); }
    var from = locate(held).box;
    if (!from) return false;
    var x = from.x + from.width / 2, y = from.y + from.height / 2;
    return [action].concat(Array.prototype.slice.call(action.labels || [])).some(function (reached) {
      var to = locate(reached).box;
      return Boolean(to) && x >= to.x && x <= to.x + to.width && y >= to.y && y <= to.y + to.height;
    });
  }
  // What the browser finds at the centre of the target, a pseudo-element counted for its element: asked only of a target
  // on screen, the boxes telling otherwise.
  function pointed(held) {
    if (!root.elementFromPoint || !held.getBoundingClientRect) return null;
    var box = held.getBoundingClientRect();
    var hit = root.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return hit && held.contains(hit) ? hit : null;
  }
  var listed = found.map(function (element, index) {
    var name = shortened(nameOf(element));
    var item = locate(element);
    if (hiddenActedOn && element === target) item.box = locate(through).box;
    item.role = roleOf(element);
    item.name = name;
    var container = containerOf(element);
    if (container) item.container = container;
    item.structure = structureOf(element);
    var choice = item.role === 'option' ? choiceOf(element) : item.role === 'radio' ? radioGroupOf(element) : pagesOf(element);
    if (choice) item.choiceOf = choice;
    if (isDisabled(element)) item.disabled = true;
    var testId = element.getAttribute('data-testid');
    if (testId) item.testId = testId;
    if (index === acted) item.acted = true;
    if (containers) item.inside = containers.filter(function (selector) { return standsIn(element, selector); });
    if (targets) item.selectedBy = targets.filter(function (selector) { return selects(element, selector); });
    if (scopes) item.scopes = scopeDepthsOf(element);
    var overlay = overlayOf(element);
    if (overlay) item.overlay = overlay;
    return item;
  });
  notePartings(listed, found);
  return listed;
}`;
