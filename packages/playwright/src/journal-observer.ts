export interface PageJournal {
  readonly subject: string;
  readonly selectCss: string;
  readonly dataSource: string;
  readonly description: string | undefined;
}

// Given to the browser as an init script: serialized and run on every document, it may use nothing outside itself.
export function observeJournalsInPage(journals: readonly PageJournal[]): void {
  type Apparition = (apparition: unknown) => void;
  for (const { subject, selectCss, dataSource, description } of journals) {
    const project = new Function('return (' + dataSource + ')')() as (element: Element) => unknown;
    // Some component libraries keep one notification in the page and show each message by a class: a message
    // is what becomes visible, or what changes while visible, not only what is inserted.
    const shownText = new WeakMap<Element, string | null>();
    const visible = (element: Element): boolean => {
      const box = element.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return false;
      return typeof element.checkVisibility === 'function' ? element.checkVisibility({ visibilityProperty: true }) : true;
    };
    const emit = (element: Element): void => {
      const send = (window as unknown as { __semanticApparition__?: Apparition }).__semanticApparition__;
      // The exposed binding may land after the parser's first nodes: try again rather than lose them.
      if (typeof send !== 'function') {
        setTimeout(() => emit(element), 20);
        return;
      }
      try {
        const index = Array.from(document.querySelectorAll(selectCss)).indexOf(element);
        send({ subject, item: project(element), index, description });
      } catch {
        // A transient element that cannot be projected must not break the observation.
      }
    };
    const follow = (element: Element): void => {
      if (!visible(element)) {
        shownText.set(element, null);
        return;
      }
      const text = element.textContent ?? '';
      if (shownText.get(element) === text) return;
      shownText.set(element, text);
      emit(element);
    };
    const scan = (node: Node | null): void => {
      const element = node instanceof Element ? node : node?.parentElement;
      if (element === null || element === undefined) return;
      const holder = element.closest(selectCss);
      if (holder !== null) follow(holder);
      element.querySelectorAll(selectCss).forEach(follow);
    };
    new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'childList') mutation.addedNodes.forEach(scan);
        else scan(mutation.target);
      }
    }).observe(document, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
  }
}
