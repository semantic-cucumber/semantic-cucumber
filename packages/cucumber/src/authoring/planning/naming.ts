import { capitalizeFirst } from '../../support/text/capitalize-first';

/** The words of a name however it is written: `order manager`, `order-manager`, `orderManager`, `OrderManager`. */
export function wordsOf(name: string): string[] {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter((word) => word !== '')
    .map((word) => word.toLowerCase());
}

export function pascalCase(name: string): string {
  return wordsOf(name)
    .map((word) => capitalizeFirst(word))
    .join('');
}

export function camelCase(name: string): string {
  const pascal = pascalCase(name);
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

export function kebabCase(name: string): string {
  return wordsOf(name).join('-');
}

// Mount points name a system by this name, and are refused by the run when it is not the one the system is written with.
export function systemNameOf(typed: string): string {
  return kebabCase(typed);
}

/** A sentence-like label: `order manager` → `Order manager`. */
export function labelOf(name: string): string {
  const words = wordsOf(name).join(' ');
  return capitalizeFirst(words);
}
