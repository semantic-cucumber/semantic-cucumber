type Attribute = string | boolean | undefined | ((event: Event) => void);
type Child = Node | string | undefined | null;

export function element<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, attributes: Record<string, Attribute> = {}, ...children: Child[]): HTMLElementTagNameMap[Tag] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) setAttribute(node, name, value);
  for (const child of children) if (child !== undefined && child !== null) node.append(child);
  return node;
}

function setAttribute(node: HTMLElement, name: string, value: Attribute): void {
  if (value === undefined || value === false) return;
  if (name === 'class') node.className = value as string;
  else if (typeof value === 'function') node.addEventListener(name.slice(2), value);
  else node.setAttribute(name, value === true ? '' : value);
}

export function byId<Found extends HTMLElement = HTMLElement>(id: string): Found {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`The page has no element "${id}".`);
  return found as Found;
}

export function findById<Found extends HTMLElement = HTMLElement>(id: string): Found | null {
  return document.getElementById(id) as Found | null;
}
