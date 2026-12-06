import type { PhraseStep } from './phrase-step';

/**
 * A shared phrase's former body, pasted as it was: the old regex's captures
 * in order, then the DataTable or DocString, `this` being the World.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- an old body declares its own `this` and argument types.
export type LegacyCode = (this: any, ...args: any[]) => unknown;

/** `.forLegacyScenarios(code)`: the body a step plays in a scenario that still has non-semantic steps. */
export interface Legacy {
  forLegacyScenarios(code: LegacyCode): void;
}

/** A scenario that keeps a single non-semantic step plays the former bodies: it is inherited. */
export function isInheritedScenario(stepTexts: readonly string[], isSemanticStep: (text: string) => boolean): boolean {
  return !stepTexts.every((text) => isSemanticStep(text));
}

/**
 * Which bodies the running scenario plays. Semantic ones only when every one of its steps is
 * semantic: a single legacy step relies on the side effects the former bodies produce.
 */
export class ScenarioWorld {
  private semantic = true;

  constructor(private readonly isSemanticStep: (text: string) => boolean) {}

  enter(stepTexts: readonly string[]): void {
    this.semantic = !isInheritedScenario(stepTexts, this.isSemanticStep);
  }

  playsLegacy(): boolean {
    return !this.semantic;
  }
}

/** What `.forLegacyScenarios()` needs: the running scenario's world, and the hook that feeds it, installed on first use. */
export interface LegacyDependencies {
  readonly world: ScenarioWorld;
  readonly install: () => void;
}

type ScenarioHook = (handler: (parameter: { readonly pickle?: { readonly steps?: readonly { readonly text: string }[] } }) => void) => void;

/** The hook is installed once, and only when a step declares a legacy body: a suite without one gets none. */
export function legacyDependencies(before: ScenarioHook, isSemanticStep: (text: string) => boolean): LegacyDependencies {
  const world = new ScenarioWorld(isSemanticStep);
  let installed = false;
  return {
    world,
    install: () => {
      if (installed) return;
      installed = true;
      before((parameter) => world.enter((parameter.pickle?.steps ?? []).map((step) => step.text)));
    },
  };
}

/** A semantic step's former body, played instead of the semantic one outside an entirely semantic scenario. */
export class LegacyFallback {
  private code: LegacyCode | undefined;

  constructor(
    private readonly step: PhraseStep,
    private readonly dependencies: LegacyDependencies | undefined,
    private readonly onDeclare: () => void = () => {},
  ) {}

  declare(code: unknown): void {
    const pattern = this.step.phrase.source;
    if (this.dependencies === undefined) throw new Error(`"${pattern}": .forLegacyScenarios() is unavailable on this registration function.`);
    if (typeof code !== 'function') throw new Error(`"${pattern}": .forLegacyScenarios() takes the former body of the step, a function.`);
    if (this.code !== undefined) throw new Error(`"${pattern}" declares two legacy bodies: a phrase has a single former body.`);
    this.dependencies.install();
    this.code = code as LegacyCode;
    this.onDeclare();
  }

  applies(): boolean {
    return this.code !== undefined && this.dependencies?.world.playsLegacy() === true;
  }

  /** No actor is resolved: outside a semantic scenario none may be declared, and the old regex wrote it as plain text. */
  async play(world: unknown, raw: readonly unknown[], attachment: unknown): Promise<unknown> {
    const values = await this.step.resolveWithoutActors(raw, world);
    return this.code?.apply(world, attachment === undefined ? values : [...values, attachment]);
  }
}
