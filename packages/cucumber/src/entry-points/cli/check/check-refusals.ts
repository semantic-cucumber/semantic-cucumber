import type { CheckResult } from '../../../model/check';

/** What check refuses, strict or not: what the run would refuse, or the report could never read. */
export function refusedByCheck(result: CheckResult): boolean {
  return (
    result.placeholders.unknown.length > 0 ||
    result.placeholders.malformed.length > 0 ||
    result.sharedPhraseCollisions.length > 0 ||
    result.unreadValues.some((value) => value.cause === 'call') ||
    result.accessProblems.length > 0 ||
    result.shapeProblems.length > 0 ||
    result.misplacedActs.length + result.misplacedActorsImports.length > 0 ||
    result.duplicateEvents.length + result.unknownFactories.length + result.unreadEventAddresses.length > 0 ||
    // The run refuses such a page at its declaration.
    result.miswrittenPageRoutes.length > 0 ||
    result.missingFactories.length + result.unnamedFactories.length > 0 ||
    // A missing tag leaves the scenario incomplete; a wrong one would mislead the report.
    result.useCaseTagProblems.some((problem) => problem.cause !== 'missing') ||
    result.triggerProblems.length > 0 ||
    result.orphanDomains.length > 0 ||
    result.scenarioCollisions.length > 0 ||
    result.routeOverlaps.length > 0 ||
    result.mountPointProblems.length > 0 ||
    result.unknownMountBackends.unknown.length > 0
  );
}
