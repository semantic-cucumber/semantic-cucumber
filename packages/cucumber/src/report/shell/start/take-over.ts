import { hydrate, options, render } from 'preact';
import type { PageContext } from './page-context';
import { screenRoot, type Screen } from './screen-root';

/**
 * Each screen of the page (`data-screen="<name>"`) given to its components, read from the view the page embeds
 * (`#<name>View`), or given the model the page holds when its container asks for it (`data-screen-model`): taken over
 * as Node wrote it in the reader language (`data-screen-locale`), drawn again in another, drawn when Node wrote
 * nothing. Returns the screens given.
 */
export function takeOverScreens(screens: Readonly<Record<string, Screen<never>>>, document: Document, context: PageContext, model?: unknown): string[] {
  options.debounceRendering = drawNowUnlessDrawing;
  const taken: string[] = [];
  for (const container of Array.from(document.querySelectorAll<HTMLElement>('[data-screen]'))) {
    const name = container.getAttribute('data-screen') ?? '';
    const screen = screens[name];
    const given = givenTo(container, name, document, model);
    if (screen === undefined || given === undefined) continue;
    try {
      // Taking over corrects a text, never an attribute: a page read in another language is drawn again whole.
      const draw = container.getAttribute('data-screen-locale') === context.locale ? hydrate : render;
      whileDrawing(() => draw(screenRoot(screen, given.view() as never, context), container));
      taken.push(name);
    } catch (failure) {
      // One screen failing leaves the others drawn: one view's defect must not take the whole report down.
      console.error(failure);
    }
  }
  return taken;
}

/**
 * What a screen is given: its own view, or the model the page already holds. A screen whose view changes with each
 * choice of the reader computes it from the model: a copy of the model's part written for it would weigh its size again.
 */
function givenTo(container: HTMLElement, name: string, document: Document, model: unknown): { readonly view: () => unknown } | undefined {
  if (container.hasAttribute('data-screen-model')) return model === undefined ? undefined : { view: () => model };
  const embedded = document.getElementById(`${name}View`);
  return embedded === null ? undefined : { view: () => JSON.parse(embedded.textContent ?? 'null') };
}

let drawing = false;

/**
 * Drawn in the click itself: the guards and the captures read the page right after a click. A
 * state set while drawing, by an effect, waits for the drawing to end: drawn at once, Preact would not yet know the
 * effect ran, and would run it again.
 */
function drawNowUnlessDrawing(draw: () => void): void {
  if (drawing) queueMicrotask(draw);
  else whileDrawing(draw);
}

function whileDrawing(draw: () => void): void {
  drawing = true;
  try {
    draw();
  } finally {
    drawing = false;
  }
}
