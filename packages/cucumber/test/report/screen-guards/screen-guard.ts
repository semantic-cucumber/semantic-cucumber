import { displayedOf, fieldAt, FIXED_WORDINGS, leavesOf, WHOLE_WORDINGS, wordsOf } from './home-page-guard';

/** Fields a screen tells by a colour, a width, a mark or a link rather than by a text, and the parts it leaves to another screen. */
export interface ScreenGuardOptions {
  readonly notText: readonly RegExp[];
  readonly outside?: string;
}

/** What the guard found wrong, all three empty when the page shows the view, all of it, and nothing else. */
export interface ScreenVerdict {
  readonly misses: readonly string[];
  readonly strays: readonly string[];
  readonly unshown: readonly string[];
}

// A number is found whole, its digits grouped or not: 72 is not shown by 720.
function shows(shownText: string, expected: string): boolean {
  if (!/^\d+$/.test(expected)) return wordsOf(shownText).includes(wordsOf(expected));
  const digits = shownText.replace(/(\d)[,.\u00a0\u202f ](?=\d{3}\b)/g, '$1');
  return new RegExp(`(^|\\D)${expected}(\\D|$)`).test(digits);
}

// happy-dom's TreeWalker, asked for texts alone, skips the elements' children: walked by hand.
function textsUnder(node: Node): Node[] {
  return node.nodeType === 3 ? [node] : Array.from(node.childNodes).flatMap(textsUnder);
}

/**
 * The guard of a screen: each place the page shows names the field of the view it shows (`data-shown`), nothing
 * is shown that is neither a field nor a fixed text of the catalog, and every field is shown in some state the walk
 * opened. A screen is inspected in each of its states, each time against the view it was drawn from.
 */
export class ScreenGuard {
  private readonly shownPaths = new Set<string>();
  private readonly leaves = new Set<string>();
  private readonly misses: string[] = [];
  private readonly strays: string[] = [];

  constructor(private readonly options: ScreenGuardOptions) {}

  inspect(label: string, part: Element, view: unknown): void {
    for (const leaf of leavesOf(view)) if (fieldAt(view, leaf) !== '') this.leaves.add(leaf);
    for (const element of [part, ...Array.from(part.querySelectorAll('[data-shown], [data-shown-title]'))]) {
      if (this.isOutside(element)) continue;
      if (element.hasAttribute('data-shown')) this.check(label, view, element, 'data-shown', element.textContent ?? '');
      if (element.hasAttribute('data-shown-title')) this.check(label, view, element, 'data-shown-title', element.getAttribute('title') ?? '');
    }
    for (const node of textsUnder(part)) {
      const host = node.parentElement;
      // A text the page sets from a key of the catalog (`data-i18n`) is fixed, whatever digits its wording holds.
      if (host === null || host.closest('[data-shown], [data-i18n]') !== null || this.isOutside(host) || ['SCRIPT', 'STYLE'].includes(host.tagName)) continue;
      const words = wordsOf(node.textContent ?? '');
      // A number is never a fixed text: one shown outside a field was computed by the page.
      if (words !== '' && !WHOLE_WORDINGS.has(words) && (/\d/.test(words) || !FIXED_WORDINGS.some((fixed) => fixed.includes(words)))) {
        this.strays.push(`${label}: « ${(node.textContent ?? '').trim()} » is neither a field of the view nor a text of the catalog`);
      }
    }
  }

  verdict(): ScreenVerdict {
    const shownSomewhere = (leaf: string) => [...this.shownPaths].some((shown) => leaf === shown || leaf.startsWith(`${shown}.`));
    return {
      misses: this.misses,
      strays: [...new Set(this.strays)],
      unshown: [...this.leaves].filter((leaf) => !this.options.notText.some((pattern) => pattern.test(leaf)) && !shownSomewhere(leaf)),
    };
  }

  private isOutside(element: Element): boolean {
    return this.options.outside !== undefined && element.closest(this.options.outside) !== null;
  }

  private check(label: string, view: unknown, element: Element, attribute: 'data-shown' | 'data-shown-title', shownText: string): void {
    const fieldPaths = (element.getAttribute(attribute) ?? '').split(' ').filter(Boolean);
    // A place whose every field is absent shows no word: a « null » printed would pass unseen otherwise.
    if (fieldPaths.length > 0 && fieldPaths.every((fieldPath) => fieldAt(view, fieldPath) === null) && element.querySelector('[data-shown]') === null && wordsOf(shownText) !== '') {
      this.misses.push(`${label}: ${fieldPaths.join(' ')} is absent, shows « ${shownText.trim()} »`);
    }
    for (const fieldPath of fieldPaths) {
      this.shownPaths.add(fieldPath);
      const field = fieldPath.endsWith('.length') ? (fieldAt(view, fieldPath.slice(0, -'.length'.length)) as unknown[] | undefined)?.length : fieldAt(view, fieldPath);
      if (field === undefined) {
        this.misses.push(`${label}: ${attribute}="${fieldPath}" names no field of the view`);
        continue;
      }
      if (field === null) continue;
      if (element.getAttribute('data-shown-as') === 'date') continue;
      const truncated = element.getAttribute('data-shown-as') === 'truncated';
      const ownText = Array.from(element.childNodes).filter((node) => node.nodeType === 3).map((node) => node.textContent ?? '').join('');
      for (const expected of displayedOf(field)) {
        const shown = truncated ? ownText === expected || (ownText.endsWith('…') && expected.startsWith(ownText.slice(0, -1))) : shows(shownText, expected);
        if (!shown) this.misses.push(`${label}: ${fieldPath} should show « ${expected} », shows « ${(truncated ? ownText : shownText).trim()} »`);
      }
    }
  }
}
