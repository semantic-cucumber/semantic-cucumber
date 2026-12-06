import { DARK_LOGO_DATA_URI } from '../../../ui/components/logo';
import { embedJsonInScript } from '../../../../support/script-json';
import { ArrangeDialog } from './arrange/ArrangeDialog';
import { GroupingHint } from './GroupingHint';
import { RailMenu } from './RailMenu';
import { RailProjects } from './RailProjects';
import type { RailScreenView } from './rail-screen-view';
import { RailSettings } from './settings/RailSettings';

/** The library's mark and name, leading to the server's home. */
function RailBrand() {
  return (
    <a class="rail-brand" href="/">
      <img class="logo" src={DARK_LOGO_DATA_URI} alt="" />
      <span>Semantic Cucumber</span>
    </a>
  );
}

/**
 * The rail: the library's mark, leading to the server's home, and every project, the current one marked where it
 * stands; at its foot, what acts on the projects and the user's settings. It carries its view: the page reads it there.
 */
export function RailScreen({ view }: { readonly view: RailScreenView }) {
  return (
    <>
      <RailBrand />
      <RailMenu view={view.menu} />
      {view.groups.length === 0 ? null : <RailProjects groups={view.groups} />}
      <div class="rail-foot">
        {view.arrange === null ? null : (
          <>
            <ArrangeDialog view={view.arrange} />
            {view.hint === null ? null : <GroupingHint hint={view.hint} />}
          </>
        )}
        <RailSettings view={view.settings} />
      </div>
      <script
        type="application/json"
        data-view=""
        id="railView"
        dangerouslySetInnerHTML={{ __html: embedJsonInScript(view) }}
      />
    </>
  );
}
