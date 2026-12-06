import { usePageContext } from '../../shell/start/page-context';
import { embedJsonInScript } from '../../../support/script-json';
import type { ServerHomeView, ServerSection } from './server-home-view';
import { shownAt } from '../../ui/text/shown';
import { ProjectTile } from './ProjectTile';

/** What moves among the projects, one kind of move: what rose, what needs a look, the last runs. */
function MoveSection({ section, path }: { readonly section: ServerSection; readonly path: string }) {
  const { translate } = usePageContext();
  return (
    <section class="moves" id={section.kind}>
      <div class="moves-head">
        <h2 {...shownAt(`${path}.title`)}>{translate(section.title)}</h2>
        <span {...shownAt(`${path}.note`)}>{translate(section.note)}</span>
      </div>
      <div class="pts">
        {section.tiles.map((tile, index) => (
          <ProjectTile tile={tile} path={`${path}.tiles.${index}`} />
        ))}
      </div>
    </section>
  );
}

/**
 * The server's home: on the desk, what moves among the projects — what rose, what needs a look — so that
 * the page says where to go before any project is chosen. It carries its view: the page reads it there.
 */
export function ServerHomeScreen({ view }: { readonly view: ServerHomeView }) {
  const { translate } = usePageContext();
  return (
    <>
      <script type="application/json" id="serverHomeView" dangerouslySetInnerHTML={{ __html: embedJsonInScript(view) }} />
      <header class="desk-head">{view.heading === null ? <h1>Semantic Cucumber</h1> : <h1 {...shownAt('heading')}>{translate(view.heading)}</h1>}</header>
      <p class="desk-lede" {...shownAt('lede')}>
        {translate(view.lede)}
      </p>
      {view.sections.map((section, at) => (
        <MoveSection section={section} path={`sections.${at}`} />
      ))}
      {view.withoutRun === null ? null : (
        <p class="moves-rest" {...shownAt('withoutRun')}>
          {translate(view.withoutRun)}
        </p>
      )}
    </>
  );
}
