import type { MigrationView } from './home-sections-view';
import { usePageContext } from '../../../../../shell/start/page-context';
import { shownAt } from '../../../../../ui/text/shown';
import { StatusDot } from '../../../../../ui/components/StatusDot';
import { useHomeActions } from '../home-actions';

const STATUS_OF = { regressions: 'failed', ready: 'passed', pending: 'other' } as const;

/** The stack played without its filter, each scenario sorted by what its tests say. */
export function Migration({ migration }: { readonly migration: MigrationView | null }) {
  const { translate } = usePageContext();
  const page = useHomeActions();
  return (
    <div class="home-sec" id="homeMigrationSec" hidden={!migration}>
      <div class="home-h" id="homeMigrationTitle" {...(migration ? shownAt('migration.title') : {})}>
        {migration ? translate(migration.title) : ''}
      </div>
      <div class="home-sub" id="homeMigrationSub" {...(migration ? shownAt('migration.sub') : {})}>
        {migration ? translate(migration.sub) : ''}
      </div>
      <div id="homeMigration">
        {migration?.groups.map((group, at) => (
          <div class="mg-group">
            <div class="mg-h">
              <span {...shownAt(`migration.groups.${at}.title`)}>{translate(group.title)}</span>
              {' · '}
              <span {...shownAt(`migration.groups.${at}.scenarios.length`)}>{group.scenarios.length}</span>
            </div>
            <div class="mg-runs">
              {group.scenarios.map(({ key, name }, rank) => (
                <a class="run-chip" data-key={key} onClick={() => page.wayReport?.open(key, '')}>
                  <StatusDot status={STATUS_OF[group.kind]} />
                  <span {...shownAt(`migration.groups.${at}.scenarios.${rank}.name`)}>{name}</span>
                </a>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
