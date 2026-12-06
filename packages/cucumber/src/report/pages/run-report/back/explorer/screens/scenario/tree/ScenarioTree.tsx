import { useLayoutEffect, useRef } from 'preact/hooks';

import { statusClass } from '../box/InlineBox';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import { shownAt } from '../../../../../../../ui/text/shown';
import type { TreeFilterScreen, TreeScreen, TreeStatus } from './scenario-tree';
import type { TreeFilter } from './tree-state';

type Viewed = HTMLElement & { shownView?: unknown };
type TreeUseCase = NonNullable<TreeScreen['domains'][number]['useCases']>[number];
type TreeScenario = NonNullable<TreeUseCase['scenarios']>[number];

export interface ScenarioTreeProps {
  readonly screen: TreeScreen;
  /** Prefixes the ids of its parts: a front's page holds the explorer's tree as well, and the two must not share an id. */
  readonly idPrefix: string;
  readonly onToggle: (node: string) => void;
  readonly onPick: (key: string) => void;
}

/** The tree of the domains, of their use cases and of their scenarios. */
export function ScenarioTree({ screen, idPrefix, onToggle, onPick }: ScenarioTreeProps) {
  const nav = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    (nav.current as Viewed | null)!.shownView = screen;
  });
  useScrollToCurrent(nav);
  return <TreeNodes screen={screen} idPrefix={idPrefix} navRef={nav} onToggle={onToggle} onPick={onPick} />;
}

/** What narrows the tree, in a bar above the tree and the scenario: a search, the actors, the run results. */
export function TreeFilterBar({ screen, idPrefix, onFilter }: { readonly screen: TreeScreen; readonly idPrefix: string; readonly onFilter: (change: Partial<TreeFilter>) => void }) {
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    (bar.current as Viewed | null)!.shownView = screen;
  });
  return (
    <div class="scn-filters" id={`${idPrefix}Filters`} ref={bar}>
      <TreeSearchField id={`${idPrefix}Filter`} text={screen.filters.text} onFilter={onFilter} />
      <TreeSelect id={`${idPrefix}Actor`} field={screen.filters.actor} path="filters.actor" onChange={(actor) => onFilter({ actor })} />
      {screen.filters.status && <TreeSelect id={`${idPrefix}Status`} field={screen.filters.status} path="filters.status" onChange={(status) => onFilter({ status })} />}
    </div>
  );
}

function useScrollToCurrent(nav: { readonly current: HTMLElement | null }): void {
  const scrolledTo = useRef<string | null>(null);
  useLayoutEffect(() => {
    const current = nav.current?.querySelector<HTMLElement>('[aria-current="true"]') ?? null;
    const key = current?.dataset['key'] ?? null;
    if (key === scrolledTo.current) return;
    scrolledTo.current = key;
    current?.scrollIntoView?.({ block: 'nearest' });
  });
}

/** The search, the first field of the bar: it searches as the reader types and clears on Escape. */
function TreeSearchField({ id, text, onFilter }: { readonly id: string; readonly text: string; readonly onFilter: (change: Partial<TreeFilter>) => void }) {
  const { translateKey } = usePageContext();
  return (
    <div class="uc-field">
      <label class="uc-field-h" for={id} data-i18n="tree.filter">
        {translateKey('tree.filter')}
      </label>
      <input
        type="text"
        id={id}
        class="scn-tree-search"
        data-i18n-placeholder="tree.filterPlaceholder"
        placeholder={translateKey('tree.filterPlaceholder')}
        value={text}
        onInput={(event) => onFilter({ text: (event.currentTarget as HTMLInputElement).value })}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && (event.currentTarget as HTMLInputElement).value) onFilter({ text: '' });
        }}
      />
    </div>
  );
}

function TreeSelect({ id, field, path, onChange }: { readonly id: string; readonly field: TreeFilterScreen; readonly path: string; readonly onChange: (value: string) => void }) {
  const { translate } = usePageContext();
  return (
    <div class="uc-field">
      <label class="uc-field-h" for={id} {...shownAt(`${path}.heading`)}>
        {translate(field.heading)}
      </label>
      <select id={id} value={field.chosen} onChange={(event) => onChange((event.currentTarget as HTMLSelectElement).value)}>
        <option value="" {...shownAt(`${path}.all`)}>
          {translate(field.all)}
        </option>
        {field.options.map((option, at) => (
          <option value={option.value} {...shownAt(`${path}.options.${at}.label`)}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function TreeNodes({
  screen,
  idPrefix,
  navRef,
  onToggle,
  onPick,
}: Pick<ScenarioTreeProps, 'screen' | 'idPrefix' | 'onToggle' | 'onPick'> & { readonly navRef: { current: HTMLElement | null } }) {
  const { translateKey } = usePageContext();
  return (
    <nav id={idPrefix} class="scn-tree" data-i18n-aria-label="tree.label" aria-label={translateKey('tree.label')} ref={navRef}>
      {screen.domains.map((domain, d) => (
        <div>
          <TreeNode kind="d" node={domain.node} open={domain.open} label={domain.title} count={domain.count} path={`domains.${d}`} labelPath="title" onToggle={onToggle} />
          {domain.useCases && (
            <div class="tree-uses">
              {domain.useCases.map((useCase, u) => (
                <>
                  <TreeNode kind={useCase.apart ? 'g' : 'u'} node={useCase.node} open={useCase.open} label={useCase.label} count={useCase.count} path={`domains.${d}.useCases.${u}`} labelPath="label" onToggle={onToggle} />
                  {useCase.scenarios && (
                    <ul class="tree-scns">
                      {useCase.scenarios.map((node, i) => (
                        <TreeLeaf node={node} path={`domains.${d}.useCases.${u}.scenarios.${i}`} onPick={onPick} />
                      ))}
                    </ul>
                  )}
                </>
              ))}
            </div>
          )}
        </div>
      ))}
    </nav>
  );
}

function TreeNode(props: {
  readonly kind: 'd' | 'u' | 'g';
  readonly node: string;
  readonly open: boolean;
  readonly label: TreeScreen['domains'][number]['title'];
  readonly count: number;
  readonly path: string;
  readonly labelPath: string;
  readonly onToggle: (node: string) => void;
}) {
  const { translate } = usePageContext();
  return (
    <button type="button" class={`tree-node tree-${props.kind}`} aria-expanded={props.open} data-node={encodeURIComponent(props.node)} onClick={() => props.onToggle(props.node)}>
      <span class="tree-label" {...shownAt(`${props.path}.${props.labelPath}`)}>
        {translate(props.label)}
      </span>{' '}
      <span class="tree-n" {...shownAt(`${props.path}.count`)}>
        {props.count}
      </span>
    </button>
  );
}

function TreeLeaf({ node, path, onPick }: { readonly node: TreeScenario; readonly path: string; readonly onPick: (key: string) => void }) {
  return (
    <li>
      <button type="button" class="tree-scn" data-key={encodeURIComponent(node.key)} aria-current={node.current} onClick={() => onPick(node.key)}>
        <StatusDot status={node.status} path={`${path}.status`} />
        <span {...shownAt(`${path}.name`)}>{node.name}</span>
      </button>
    </li>
  );
}

function StatusDot({ status, path }: { readonly status: TreeStatus | null; readonly path: string }) {
  const { translate } = usePageContext();
  if (status === null) return null;
  return <span class={`scn-dot ${statusClass(status.status)}`} title={translate(status.label)} data-shown-title={`${path}.label`}></span>;
}
