import { CurrentStepHolder } from '../steps/current-step';
import { StepCatalogue } from '../steps/step-catalogue';
import { UsageLog } from '../steps/usage-log';

/** Global because Cucumber's registration is; the underlying units hold no global state, this is the only instance. */
export const catalogue = new StepCatalogue();

/** Filled only when diagnostics are enabled. */
export const usage = new UsageLog();

/** Set by the diagnostics hook. */
export const currentStep = new CurrentStepHolder();
