import { CATALOGS, createTranslator, type MessageKey, type Translate } from '../i18n';
import { describeRouteOverlaps, routeOverlaps, type DeclaredRoute } from './route-overlaps';

export interface UnknownMountBackends {
  readonly unknown: readonly string[];
  /** Sorted, each once: what the mount point could have named. */
  readonly declared: readonly string[];
}

/**
 * The mount points that name no backend of a declared external API, with the backends there are: a typo, or a
 * backend renamed in the code and not in `semantic-cucumber.json`, would otherwise leave its mocks at the root unseen.
 */
export function unknownMountBackends(mountPoints: Readonly<Record<string, unknown>>, declaredBackends: readonly string[]): UnknownMountBackends {
  return {
    unknown: Object.keys(mountPoints).filter((backend) => !declaredBackends.includes(backend)),
    declared: [...new Set(declaredBackends)].sort(),
  };
}

/** The same lines for check and for the run, which refuse the same mount points. */
export function describeUnknownMountBackends({ unknown, declared }: UnknownMountBackends, translate: Translate<MessageKey>): string[] {
  if (unknown.length === 0) return [];
  return [
    translate('check.unknownMountBackends', { count: unknown.length }),
    ...unknown.map((backend) => `    mocks.mountPoints.${backend}`),
    declared.length === 0 ? translate('check.unknownMountBackends.noApi') : translate('check.unknownMountBackends.remedy', { backends: declared.join(', ') }),
  ];
}

/**
 * Why the run stops before its first scenario: a mount point for no backend, then a route two backends share. Raised,
 * so in English like every error of the library, with the lines check writes.
 */
export function declaredRoutesRefusal(
  mountPoints: Readonly<Record<string, unknown>>,
  routes: readonly DeclaredRoute[],
  declaredBackends: readonly string[],
): string | undefined {
  const english = createTranslator(CATALOGS.en, 'en');
  const unknown = describeUnknownMountBackends(unknownMountBackends(mountPoints, declaredBackends), english);
  const refusal = unknown.length > 0 ? unknown : describeRouteOverlaps(routeOverlaps(routes), english);
  return refusal.length > 0 ? refusal.join('\n') : undefined;
}
