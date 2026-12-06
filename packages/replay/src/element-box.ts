/**
 * The box an element shows on screen, `(element) => { x, y, width, height }`. An element in `display: contents` draws
 * no box of its own, only its children do: an Angular host often is one, and its zero box at the page's origin framed
 * the logo. Its box is then the union of what its children draw, a child in `display: contents` read the same way. A
 * child the browser does not show (hidden, transparent) is left out, its own visible descendants read. A child out of
 * the flow (absolute, fixed, an open popover, a modal dialog) counts only when nothing else draws: an open tooltip or a
 * label moved off screen for screen readers would stretch the box across the page. An element that draws nothing keeps
 * its empty box: the replay places it on what shows.
 *
 * A plain string, never a transpiled function: it runs in the page and in the replay, where a bundler's helpers do not
 * exist.
 */
export const ELEMENT_BOX_SOURCE = `function (element) {
  function plain(box) { return { x: box.x, y: box.y, width: box.width, height: box.height }; }
  function drawn(box) { return box.width * box.height > 0; }
  function styleOf(node) { return node.ownerDocument.defaultView.getComputedStyle(node); }
  function matches(node, selector) { try { return node.matches(selector); } catch (error) { return false; } }
  function outOfFlow(node, style) {
    return style.position === 'absolute' || style.position === 'fixed' || matches(node, ':popover-open') || matches(node, 'dialog:modal');
  }
  function hidden(style) { return style.visibility === 'hidden' || style.visibility === 'collapse'; }
  function shown(node, style) {
    return typeof node.checkVisibility === 'function' ? node.checkVisibility({ visibilityProperty: true, opacityProperty: true }) : !hidden(style);
  }
  function textBoxes(text) {
    var range = text.ownerDocument.createRange();
    range.selectNodeContents(text);
    return Array.prototype.slice.call(range.getClientRects()).filter(drawn);
  }
  function contentBoxes(parent, inFlow, aside) {
    Array.prototype.forEach.call(parent.childNodes, function (child) {
      if (child.nodeType === 3) {
        if (!hidden(styleOf(parent))) Array.prototype.push.apply(inFlow, textBoxes(child));
        return;
      }
      if (child.nodeType !== 1) return;
      var style = styleOf(child);
      if (style.display === 'contents') { contentBoxes(child, inFlow, aside); return; }
      if (!shown(child, style)) {
        // A hidden element may hold a descendant made visible again; a transparent one hides them all.
        if (hidden(style) && style.opacity !== '0') contentBoxes(child, inFlow, aside);
        return;
      }
      var box = child.getBoundingClientRect();
      if (drawn(box)) (outOfFlow(child, style) ? aside : inFlow).push(box);
    });
  }
  var own = element.getBoundingClientRect();
  // A page taken down, the replay having moved on, has no style left to read.
  if (!element.ownerDocument.defaultView) return plain(own);
  if (drawn(own) || styleOf(element).display !== 'contents') return plain(own);
  var inFlow = [];
  var aside = [];
  contentBoxes(element, inFlow, aside);
  var boxes = inFlow.length > 0 ? inFlow : aside;
  if (boxes.length === 0) return plain(own);
  var left = Math.min.apply(null, boxes.map(function (box) { return box.x; }));
  var top = Math.min.apply(null, boxes.map(function (box) { return box.y; }));
  var right = Math.max.apply(null, boxes.map(function (box) { return box.x + box.width; }));
  var bottom = Math.max.apply(null, boxes.map(function (box) { return box.y + box.height; }));
  return { x: left, y: top, width: right - left, height: bottom - top };
}`;
