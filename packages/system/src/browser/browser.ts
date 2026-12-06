import type { System } from '../core/system';
import { browserDriver } from '../drivers/driver-registry';
import type { DeclaredView } from '../core/tables';
import { declarationSeal, declareView, type DeclarationSeal } from '../core/view-declaration';

/**
 * A family marker, not an observable: like `PushChannelSystem`, the pages expose the observables, as a database's
 * tables would. Declared like every family: `Systems.Browser.create({ name })`, or
 * `class X extends Systems.Browser.with({ name })`.
 */
export abstract class BrowserSystem implements System {
  declare readonly name: string;

  readonly family = 'ui';

  protected constructor(seal: DeclarationSeal, declaration: BrowserDeclaration) {
    declareView(this, seal, 'Browser', declaration);
  }

  /** Called once before the first scenario: an observer set after the act would miss the toast it raised. */
  async watch(): Promise<void> {
    await browserDriver().watch();
  }

  static with(declaration: BrowserDeclaration): DeclaredView<BrowserSystem, object> {
    class Declared extends BrowserSystem {
      override readonly name = declaration.name;

      constructor() {
        super(declarationSeal(), declaration);
      }
    }
    return Declared;
  }

  static create(declaration: BrowserDeclaration): BrowserSystem {
    return new (BrowserSystem.with(declaration))();
  }
}

/** What the browser view declares: its name. */
export interface BrowserDeclaration {
  readonly name: string;
}
