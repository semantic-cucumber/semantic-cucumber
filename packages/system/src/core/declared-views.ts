/** What a view says the library does with it; both default to `true`. */
export interface ViewSettings {
  /** The library calls the view's `reset()` before every scenario. `false` keeps its data, or leaves the call to the project. */
  readonly resetEachScenario?: boolean;
  /** The view's tables, collections and keys are watched for writes that no effect phrase checks. */
  readonly watchUnassertedWrites?: boolean;
}

/** A view the library built, as the run treats it. */
export interface RegisteredView {
  readonly view: object;
  readonly resetEachScenario: boolean;
  readonly watchUnassertedWrites: boolean;
}

const declared: RegisteredView[] = [];
const builtLate: object[] = [];
let closed = false;

/**
 * Called by the constructor of every family: a view registers where it is written, so no list can forget it.
 * After the run started, a view is set aside: reset and subscribed by nobody, the run says so once.
 */
export function registerView(view: object, settings: ViewSettings, name: string): void {
  if (settings.resetEachScenario === true && typeof (view as { reset?: unknown }).reset !== 'function') {
    throw new Error(`"${name}" asks to be reset before every scenario, but has no reset(): write one, or remove resetEachScenario.`);
  }
  if (closed) {
    builtLate.push(view);
    return;
  }
  declared.push({
    view,
    resetEachScenario: settings.resetEachScenario ?? true,
    watchUnassertedWrites: settings.watchUnassertedWrites ?? true,
  });
}

/** The views built so far, in the order they were built. */
export function declaredViews(): readonly RegisteredView[] {
  return declared;
}

/** Called when the run starts: a view built from then on is one the run cannot reset nor subscribe. */
export function closeDeclaredViews(): void {
  closed = true;
}

export function viewsBuiltLate(): readonly object[] {
  return builtLate;
}

/** @internal — the library's unit tests start from nothing, as with `forgetDrivers`. */
export function forgetDeclaredViews(): void {
  declared.length = 0;
  builtLate.length = 0;
  closed = false;
}
