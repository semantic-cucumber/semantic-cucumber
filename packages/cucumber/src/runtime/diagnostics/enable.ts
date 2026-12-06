import type { MessageKey, Translate } from '../../i18n';
import type { CurrentStepHolder } from '../steps/current-step';
import { narrativeRoleOf } from '../../vocabulary/steps/narrative-role';
import type { UsageLog } from '../steps/usage-log';
import { findRoleMismatches } from './role-mismatch';
import { formatReport } from './report';

export interface StepHookParameter {
  readonly pickle?: { readonly name?: string };
  readonly pickleStep?: { readonly text?: string; readonly type?: string };
  readonly gherkinDocument?: { readonly uri?: string };
}

export interface DiagnosticsDependencies {
  readonly usage: UsageLog;
  readonly currentStep: CurrentStepHolder;
  readonly beforeStep: (handler: (parameter: StepHookParameter) => void) => void;
  readonly afterAll: (handler: () => void) => void;
  readonly write: (text: string) => void;
  readonly colour: boolean;
  readonly translate: Translate<MessageKey>;
}

/**
 * Explicit opt-in: the import replacement promises to change nothing, and installing hooks adds a line to Cucumber's
 * summary.
 */
export function installDiagnostics(deps: DiagnosticsDependencies): void {
  deps.beforeStep((parameter) => {
    deps.currentStep.enter({
      role: narrativeRoleOf(parameter.pickleStep?.type),
      text: parameter.pickleStep?.text ?? '',
      scenario: parameter.pickle?.name ?? '',
      feature: (parameter.gherkinDocument?.uri ?? '').replace(/\\/g, '/'),
    });
  });

  deps.afterAll(() => {
    const usages = deps.usage.entries();
    const report = formatReport(findRoleMismatches(usages), {
      colour: deps.colour,
      observed: usages.length,
      translate: deps.translate,
    });

    if (report !== '') deps.write(`${report}\n`);
  });
}
