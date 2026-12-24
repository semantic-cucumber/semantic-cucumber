import { PropertySymbol, Window as HappyWindow } from 'happy-dom';

/**
 * What the pages of the report need, and happy-dom leaves out unless asked since a script could reach Node through it:
 * the pages opened here are those the library writes.
 */
export const PAGE_SETTINGS = {
  enableJavaScriptEvaluation: true,
  suppressInsecureJavaScriptEnvironmentWarning: true,
  enableCSSFileLoading: true,
  enableIframePageLoading: true,
} as const;

/** The window of a page that runs its scripts. A page only read is opened in the `Window` of happy-dom. */
export class Window extends HappyWindow {
  constructor(options: ConstructorParameters<typeof HappyWindow>[0] = {}) {
    super({ ...options, settings: { ...PAGE_SETTINGS, ...options.settings } });
  }

  /** happy-dom wraps a script in a function of its own: its `this` is made the window again, where rrweb sets itself. */
  override [PropertySymbol.evaluateScript](code: string, options?: { filename?: string }): unknown {
    const evaluated: unknown = super[PropertySymbol.evaluateScript](code, options);
    return typeof evaluated === 'function' ? evaluated.bind(this) : evaluated;
  }
}
