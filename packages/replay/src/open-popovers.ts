export const OPEN_POPOVER_ATTRIBUTE = 'data-semantic-replay-popover-open';

// rrweb keeps an open dialog, never an open popover: only the browser knows one is open, where it drew it and which
// one lies on top, and the replay cannot tell these from the page, an app placing its menus by script, by CSS anchors
// or by the button that opened them. The mark carries them: "x y width height rank", rank 0 lowest. A popover still
// sliding or growing into place has only its rank: drawn halfway, it would be pinned halfway, while the replay settles
// it where its app ends it. A fade, a colour, a corner rounding leave its box as it ends: it is kept. Finishing its
// animations to measure it would fire the ends the app listens to, in the middle of the test. The browser gives no order of its top layer: where two popovers overlap, the one on top at
// a point of both says it, the page's order settling the rest. A browser older than popovers cannot query them, and has
// none open.
export const MARK_OPEN_POPOVERS_SOURCE = `function (page, mirror) {
  var open;
  try { open = Array.prototype.slice.call(page.querySelectorAll(':popover-open')); } catch (error) { return; }
  function lies(element, inside) { return element === inside || element.contains(inside); }
  function onTop(upper, lower) {
    var a = upper.getBoundingClientRect(), b = lower.getBoundingClientRect(), view = page.defaultView;
    var left = Math.max(a.left, b.left, 0), right = Math.min(a.right, b.right, view.innerWidth);
    var top = Math.max(a.top, b.top, 0), bottom = Math.min(a.bottom, b.bottom, view.innerHeight);
    if (right <= left || bottom <= top) return false;
    var stack = Array.prototype.slice.call(page.elementsFromPoint((left + right) / 2, (top + bottom) / 2));
    var upperAt = stack.findIndex(function (element) { return lies(upper, element); });
    var lowerAt = stack.findIndex(function (element) { return lies(lower, element); });
    return upperAt >= 0 && (lowerAt < 0 || upperAt < lowerAt);
  }
  // The browser names each side and corner apart (borderTopColor, borderTopLeftRadius): matched by their ending. An
  // animation naming no property, through a custom property, may move anything.
  var TIMING = ['offset', 'computedOffset', 'easing', 'composite'];
  var MOVES_NOTHING = /^(opacity|filter|backdropFilter|visibility|fill|stroke|outline.*)$|(Color|Radius|Shadow)$/;
  function movesThePopover(animation) {
    var effect = animation.effect;
    if (animation.playState !== 'running' || !effect || !isFinite(effect.getComputedTiming().endTime)) return false;
    if (typeof effect.getKeyframes !== 'function') return true;
    var animated = [];
    effect.getKeyframes().forEach(function (keyframe) {
      Object.keys(keyframe).forEach(function (property) { if (TIMING.indexOf(property) < 0) animated.push(property); });
    });
    return animated.length === 0 || animated.some(function (property) { return !MOVES_NOTHING.test(property); });
  }
  function moving(popover) {
    return typeof popover.getAnimations === 'function' && popover.getAnimations().some(movesThePopover);
  }
  var ranked = [];
  while (open.length > 0) {
    var lowest = open.findIndex(function (popover) {
      return open.every(function (other) { return other === popover || lies(popover, other) || lies(other, popover) || !onTop(popover, other); });
    });
    ranked.push(open.splice(lowest < 0 ? 0 : lowest, 1)[0]);
  }
  ranked.forEach(function (popover, rank) {
    var serialized = mirror.getMeta(popover);
    if (!serialized || !serialized.attributes) return;
    var box = popover.getBoundingClientRect();
    serialized.attributes['${OPEN_POPOVER_ATTRIBUTE}'] = moving(popover) ? String(rank) : [box.x, box.y, box.width, box.height, rank].join(' ');
  });
}`;
