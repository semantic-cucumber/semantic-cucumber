import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useState } from 'preact/hooks';
import { usePageContext } from '../../../shell/start/page-context';
import { shownAt } from '../../../ui/text/shown';
import { foldsAfter, keepFolds, readerFolds, startsFolded } from './rail-folds';
import { RailEntry } from './RailEntry';
import type { RailApplication, RailGroup } from './rail-view';

const browserStorage = (): Storage => window.localStorage;

/** An application of the rail, its projects folded away or shown as the reader left them. */
function RailApplicationSection(props: {
  readonly application: RailApplication;
  readonly path: string;
  readonly oneApplicationCurrent: boolean;
  readonly children: ComponentChildren;
}) {
  const { translate } = usePageContext();
  const { application, path } = props;
  // Node writes every application open: the reader's folds are the browser's, applied once the rail is taken over.
  const [folded, setFolded] = useState(false);
  useLayoutEffect(() => {
    if (startsFolded(application, props.oneApplicationCurrent, readerFolds(browserStorage))) setFolded(true);
  }, []);
  const toggle = () => {
    setFolded(!folded);
    keepFolds(browserStorage, foldsAfter(readerFolds(browserStorage), application.name, !folded));
  };
  return (
    <section class={`rail-app${application.current ? ' current' : ''}${folded ? ' closed' : ''}`} data-application={application.name}>
      <div class={`rail-app-head${application.shown ? ' shown' : ''}`}>
        <button class="rail-fold" type="button" aria-expanded={folded ? 'false' : 'true'} aria-label={translate(application.fold)} onClick={toggle}></button>
        <a class="rail-app-name" href={application.href} aria-current={application.shown ? 'page' : undefined} {...shownAt(`${path}.application.name`)}>
          {application.name}
        </a>
        <span class="rail-app-count" {...shownAt(`${path}.application.count`)}>
          {translate(application.count)}
        </span>
      </div>
      {props.children}
    </section>
  );
}

function RailGroupOf({ group, path, oneApplicationCurrent }: { readonly group: RailGroup; readonly path: string; readonly oneApplicationCurrent: boolean }) {
  const { translate } = usePageContext();
  const entries = (
    <ul class="rail-list">
      {group.projects.map((entry, index) => (
        <RailEntry entry={entry} path={`${path}.projects.${index}`} />
      ))}
    </ul>
  );
  return (
    <>
      {group.heading === null ? null : <h2 {...shownAt(`${path}.heading`)}>{translate(group.heading)}</h2>}
      {group.application === null ? (
        entries
      ) : (
        <RailApplicationSection application={group.application} path={path} oneApplicationCurrent={oneApplicationCurrent}>
          {entries}
        </RailApplicationSection>
      )}
    </>
  );
}

/** The projects of the rail, grouped by application; the list never reorders under the hand. */
export function RailProjects({ groups }: { readonly groups: readonly RailGroup[] }) {
  const oneApplicationCurrent = groups.some((group) => group.application?.current === true);
  return (
    <nav class="rail-projects" id="projects">
      {groups.map((group, index) => (
        <RailGroupOf group={group} path={`groups.${index}`} oneApplicationCurrent={oneApplicationCurrent} />
      ))}
    </nav>
  );
}
