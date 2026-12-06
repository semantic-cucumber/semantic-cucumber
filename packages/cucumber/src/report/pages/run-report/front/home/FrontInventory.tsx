import type { FrontFactScreen, FrontInventoryScreen } from './front-home-view';
import { usePageContext } from '../../../../shell/start/page-context';
import { shownAt } from '../../../../ui/text/shown';

/** Without a run, only what the code declares is true: the inventory, and what is left to migrate. */
export function FrontInventory({ inventory, onDraft }: { readonly inventory: FrontInventoryScreen; readonly onDraft: (draft: number) => void }) {
  const { translate } = usePageContext();
  const migrate = inventory.migrate;
  const [first, second, third, fourth] = inventory.facts;
  return (
    <>
      <div class="fh-norun" {...shownAt('inventory.banner')} dangerouslySetInnerHTML={{ __html: translate(inventory.banner) }} />
      <div class="fh-h" {...shownAt('inventory.title')}>
        {translate(inventory.title)}
      </div>
      <p class="fh-sub" {...shownAt('inventory.sub')}>
        {translate(inventory.sub)}
      </p>
      <div class="fh-health fh-inventory">
        <Fact fact={first!} path="inventory.facts.0" />
        <div class="fh-sep"></div>
        <Fact fact={second!} path="inventory.facts.1" />
        <div class="fh-sep"></div>
        <Fact fact={third!} path="inventory.facts.2" />
        {fourth && (
          <>
            <div class="fh-sep"></div>
            <Fact fact={fourth} path="inventory.facts.3" />
          </>
        )}
      </div>
      <div class="fh-h" {...shownAt('inventory.migrate.title')}>
        {translate(migrate.title)}
        {migrate.count !== null && (
          <span class="n" {...shownAt('inventory.migrate.count')}>
            {migrate.count}
          </span>
        )}
      </div>
      <p class="fh-sub" {...shownAt('inventory.migrate.sub')}>
        {translate(migrate.sub)}
      </p>
      {migrate.drafts.length > 0 && (
        <ul class="fh-drafts">
          {migrate.drafts.map((draft, index) => (
            <li>
              <a class="fh-draft" data-i={index} {...shownAt(`inventory.migrate.drafts.${index}.name`)} onClick={() => onDraft(index)}>
                {draft.name}
              </a>
              <span class="n" {...shownAt(`inventory.migrate.drafts.${index}.count`)}>
                {translate(draft.count)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Fact({ fact, path }: { readonly fact: FrontFactScreen; readonly path: string }) {
  const { translate } = usePageContext();
  return (
    <div class="fh-stat">
      <span class="fh-n" {...shownAt(`${path}.count`)}>
        {fact.count}
      </span>
      <span class="fh-l" {...shownAt(`${path}.label`)}>
        {translate(fact.label)}
      </span>
      {fact.detail && (
        <span class="fh-fact-d" {...shownAt(`${path}.detail`)}>
          {translate(fact.detail)}
        </span>
      )}
    </div>
  );
}
