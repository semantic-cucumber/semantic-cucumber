import { namedContainer } from './coverage/declarations/page-declarations';

export interface GherkinOf {
  readonly gherkin?: readonly { readonly systems?: readonly { readonly key: string }[] }[];
}

/** The scenarios that read a page region, found by the region's observable key (`dom:/tasks::dialog`). */
export function readersOf<S extends GherkinOf>(systemKey: string, scenarios: readonly S[]): S[] {
  return scenarios.filter((scenario) =>
    (scenario.gherkin ?? []).some((step) => (step.systems ?? []).some((system) => system.key === systemKey)),
  );
}

/** What the run gives to judge the use of the declared elements: the same in the Elements and the Pages tabs. */
export interface ElementRun {
  readonly actions?: readonly {
    readonly scenarios: readonly string[];
    readonly declaredAs?: { readonly route: string; readonly key: string };
    /** The page or the layout whose scope held it, `*` for the layout. */
    readonly seenOn?: string;
    /** The named element it acts inside, as the screen said it: `dialog « New address »`. */
    readonly container?: string;
  }[];
  /** The scenarios, whose steps say which regions they read: a run without replay leaves no frame of the read. */
  readonly scenarios?: readonly (GherkinOf & { readonly key: string })[];
  /** Whether the scenario passed: the run does not tell where one that failed stopped, before its read or after. */
  readonly played?: (scenario: string) => boolean;
  /** Whether a read of the screen found something in the region: its locator finds the element. */
  readonly seenPresent?: (systemKey: string) => boolean;
  /** Whether a read of the screen counted nothing in the region. */
  readonly seenAbsent?: (systemKey: string) => boolean;
  /** The actions declared by their name that no measured screen of their page showed. */
  readonly neverShown?: readonly { readonly route: string; readonly key: string }[];
}

export const NO_RUN: ElementRun = {};

interface UsePage {
  readonly kind: string;
  readonly route?: string;
  readonly regions?: readonly { readonly key: string; readonly kind?: string; readonly serialized?: { readonly kind: string; readonly role?: string; readonly name?: string } }[];
  readonly elements?: readonly { readonly key: string; readonly scenarios: readonly string[]; readonly landmarkFor?: readonly string[]; readonly shot?: object }[];
}

export interface ElementUse {
  readonly scenarios: readonly string[];
  readonly onlyAbsent?: true;
  /** The scenarios that waited for it without acting on it: a use of the element, though no action on it. */
  readonly landmarkFor?: readonly string[];
  /** A declared action no screen of its page showed, and no other trace of the run either. */
  readonly neverShown?: true;
}

/**
 * Who used a declared element, from every trace the run left of it: the frames that read or touched it, the readers a
 * run without replay leaves only in its steps, the actions the screen saw for it. A region checked only for not being
 * there was read, but nothing proves its locator finds anything: every check that it is absent passes with a wrong
 * selector. An action counts for a declaration of the page or the layout it belongs to only: an action of the layout that
 * a page declares too was touched on screens the run does not tell apart, some of them never that page's. Gestures
 * acted inside a region prove it present, a dialog typed into before a Then checks it closed.
 */
export function elementUseOf(page: UsePage, key: string, region: boolean, run: ElementRun): ElementUse {
  const route = page.route ?? '*';
  const evidence = (page.elements ?? []).find((element) => element.key === key);
  const systemKey = `dom:${page.kind === 'layout' ? 'layout' : route}::${key}`;
  const played = run.played ?? (() => true);
  const readers = region ? readersOf(systemKey, run.scenarios ?? []).map((scenario) => scenario.key).filter(played) : [];
  const onThisPage = (run.actions ?? []).filter((action) => action.seenOn === undefined || action.seenOn === route || route === '*');
  const actedBy = onThisPage.filter((action) => action.declaredAs?.route === route && action.declaredAs.key === key).flatMap((action) => action.scenarios);
  const actedInside = onThisPage.some((action) => action.scenarios.length > 0 && action.container !== undefined && action.container === containerOf(page, key));
  const scenarios = [...new Set([...(evidence?.scenarios ?? []), ...readers, ...actedBy])];
  // A target waited for was seen shown: `waitFor` waits for it visible.
  const waitedFor = evidence?.landmarkFor ?? [];
  const seen = evidence?.shot !== undefined || actedBy.length > 0 || actedInside || waitedFor.length > 0 || (run.seenPresent?.(systemKey) ?? false);
  // A frame of the replay without the element, or a read that counted nothing: a run that kept neither says nothing.
  const seenMissing = (evidence?.scenarios.length ?? 0) > 0 || (run.seenAbsent?.(systemKey) ?? false);
  const neverShown = !seen && (run.neverShown ?? []).some((element) => element.route === route && element.key === key);
  return {
    scenarios,
    ...(region && !seen && seenMissing ? { onlyAbsent: true as const } : {}),
    ...(waitedFor.length > 0 ? { landmarkFor: waitedFor } : {}),
    ...(neverShown ? { neverShown: true as const } : {}),
  };
}

// How the screen names a region declared by its role and name, as the container of the actions inside it. A button, a
// link, a textbox or a checkbox holds no action: the one the screen shows under its own name is the element itself.
const HOLDS_NO_ACTION: readonly string[] = ['BUTTON', 'LINK', 'TEXTBOX', 'CHECKBOX'];

function containerOf(page: UsePage, key: string): string | undefined {
  const region = (page.regions ?? []).find((candidate) => candidate.key === key);
  if (region?.kind !== undefined && HOLDS_NO_ACTION.includes(region.kind)) return undefined;
  const serialized = region?.serialized;
  return serialized?.kind === 'role' && serialized.role !== undefined && serialized.name !== undefined ? namedContainer(serialized.role, serialized.name) : undefined;
}
