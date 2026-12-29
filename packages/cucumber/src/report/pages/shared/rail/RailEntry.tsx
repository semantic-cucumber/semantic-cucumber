import { usePageContext } from '../../../shell/start/page-context';
import { ProjectMark } from '../../../ui/components/ProjectMark';
import { shownAt } from '../../../ui/text/shown';
import type { RailClone, RailEntry as Entry } from './rail-view';

function FrontIcon() {
  return (
    <svg class="rail-front" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="2" y="3" width="12" height="8" rx="1" />
      <path d="M6 13.5h4M8 11v2.5" />
    </svg>
  );
}

function CloneLine({ clone, path }: { readonly clone: RailClone; readonly path: string }) {
  const { translate } = usePageContext();
  const body = (
    <>
      <span class="rail-where" {...shownAt(`${path}.folder`)}>
        {clone.folder}
      </span>
      {clone.run === null ? null : (
        <span class={`rail-run${clone.running ? ' running' : ''}`} {...shownAt(`${path}.run`)}>
          {translate(clone.run)}
        </span>
      )}
    </>
  );
  const kind = `rail-clone${clone.state === '' ? '' : ` ${clone.state}`}`;
  const current = clone.state === 'current' ? 'page' : undefined;
  return (
    <li>
      {clone.href === null ? (
        <div class={kind} aria-current={current} title={clone.said} data-shown-title={`${path}.said`}>
          {body}
        </div>
      ) : (
        <a class={kind} aria-current={current} href={clone.href} title={clone.said} data-shown-title={`${path}.said`}>
          {body}
        </a>
      )}
    </li>
  );
}

/** A project of the rail: its mark, its name, where it lives when a namesake has the same, its last run; the current one marked. */
export function RailEntry({ entry, path }: { readonly entry: Entry; readonly path: string }) {
  const { translate } = usePageContext();
  const mark = <ProjectMark mark={entry.mark} path={`${path}.mark.letters`} />;
  const body = (
    <>
      {entry.state === 'current' ? <span class="rail-current" aria-hidden="true"></span> : null}
      {entry.front === null ? (
        mark
      ) : (
        <span class="rail-mark" title={translate(entry.front)} data-shown-title={`${path}.front`}>
          {mark}
          <FrontIcon />
        </span>
      )}
      <span class="rail-text">
        <span class="rail-name" {...shownAt(`${path}.name`)}>
          {entry.name}
        </span>
        {entry.folder === null ? null : (
          <span class="rail-where" {...shownAt(`${path}.folder`)}>
            {entry.folder}
          </span>
        )}
        {entry.run === null ? null : (
          <span class={`rail-run${entry.running ? ' running' : ''}`} {...shownAt(`${path}.run`)}>
            {translate(entry.run)}
          </span>
        )}
      </span>
    </>
  );
  const kind = `rail-project${entry.state === '' ? '' : ` ${entry.state}`}`;
  // With clones, the page shown is that of one of them, marked below.
  const current = entry.state === 'current' && entry.clones.length === 0 ? 'page' : undefined;
  return (
    <li>
      {entry.href === null ? (
        <div class={kind} aria-current={current} title={entry.said} data-shown-title={`${path}.said`}>
          {body}
        </div>
      ) : (
        <a class={kind} aria-current={current} href={entry.href} title={entry.said} data-shown-title={`${path}.said`}>
          {body}
        </a>
      )}
      {entry.clones.length === 0 ? null : (
        <ul class="rail-clones">
          {entry.clones.map((clone, index) => (
            <CloneLine clone={clone} path={`${path}.clones.${index}`} />
          ))}
        </ul>
      )}
    </li>
  );
}
