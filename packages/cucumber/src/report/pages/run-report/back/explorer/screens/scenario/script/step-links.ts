/** A step names a system by its runtime key, a tile by its declared or measured name: either may be the finer one. */
function namesSystem(named: string, key: string): boolean {
  return named === key || named.startsWith(`${key}:`) || named.startsWith(`${key} → `) || named.startsWith(`${key} / `);
}

function sameSystem(stepKey: string, tileSystem: string): boolean {
  return namesSystem(stepKey, tileSystem) || namesSystem(tileSystem, stepKey) || stepKey.startsWith(`${tileSystem}.`) || tileSystem.startsWith(`${stepKey}.`);
}

/** A step that names a database and one of its tables links by the table: the database alone would light every table. */
function finestKeysOf(keys: readonly string[]): string[] {
  return keys.filter((key) => !keys.some((other) => other !== key && other.startsWith(`${key}.`)));
}

/**
 * Hovering a step lights the nodes of the Box it touches, and a node the steps that touch it. The Box is a screen of its
 * own, drawn again on its own: the link is laid each time either is drawn, the one laid before undone first.
 */
export function linkStepsToNodes(script: Element, box: Element, core: Element | null): () => void {
  const tiles = Array.from(box.querySelectorAll<HTMLElement>('.uc-card[data-system]')).filter((tile) => !tile.closest('.uc-inline'));
  const undoings: (() => void)[] = [];
  for (const line of Array.from(script.querySelectorAll<HTMLElement>('.gk-line'))) {
    const keys: string[] = line.dataset.systems ? JSON.parse(decodeURIComponent(line.dataset.systems)) : [];
    const nodes: Element[] = tiles.filter((tile) => finestKeysOf(keys).some((key) => sameSystem(key, tile.dataset.key ?? tile.dataset.system ?? '')));
    if (line.hasAttribute('data-core') && core) nodes.push(core);
    if (nodes.length === 0) continue;
    line.classList.add('gk-linked');
    const light = (on: boolean) => {
      line.classList.toggle('lit', on);
      nodes.forEach((node) => node.classList.toggle('lit', on));
    };
    const enter = () => light(true);
    const leave = () => light(false);
    [line, ...nodes].forEach((element) => {
      element.addEventListener('mouseenter', enter);
      element.addEventListener('mouseleave', leave);
    });
    undoings.push(() => {
      line.classList.remove('gk-linked');
      [line, ...nodes].forEach((element) => {
        element.removeEventListener('mouseenter', enter);
        element.removeEventListener('mouseleave', leave);
      });
    });
  }
  return () => undoings.forEach((undo) => undo());
}
