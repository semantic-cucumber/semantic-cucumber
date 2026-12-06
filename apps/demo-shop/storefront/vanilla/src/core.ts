// The least reactivity the twin needs: enough to prove the test client depends on no rendering model.
export interface Signal<T> {
  get(): T;
  set(value: T): void;
  update(fn: (value: T) => T): void;
  subscribe(fn: (value: T) => void): () => void;
}

export function signal<T>(initial: T): Signal<T> {
  let value = initial;
  const subscribers = new Set<(value: T) => void>();
  const notify = () => subscribers.forEach((fn) => fn(value));
  return {
    get: () => value,
    set: (next) => {
      value = next;
      notify();
    },
    update: (fn) => {
      value = fn(value);
      notify();
    },
    subscribe: (fn) => {
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },
  };
}

type Child = Node | string | number | null | undefined | false;

// `on*` props become listeners, `value`/`checked`/`draggable` properties, the rest attributes: no virtual DOM.
export function h(tag: string, props: Record<string, unknown> = {}, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.className = String(value);
    else if (key === 'value' || key === 'checked' || key === 'draggable') (el as unknown as Record<string, unknown>)[key] = value;
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value as EventListener);
    else el.setAttribute(key, String(value));
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}
