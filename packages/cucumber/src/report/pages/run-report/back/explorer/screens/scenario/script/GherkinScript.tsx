import type { ScriptScreen } from './script-view';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import { shownAt } from '../../../../../../../ui/text/shown';
import { GherkinLine } from './GherkinLine';

/** A scenario as written, its title when it stands alone, every step a line; « no step » when it has none. */
export function GherkinScript({ script, prefix = '' }: { readonly script: ScriptScreen; readonly prefix?: string }) {
  const { translate } = usePageContext();
  return (
    <>
      {script.title !== null && (
        <div class="gk-title" {...shownAt(`${prefix}title`)}>
          {script.title}
        </div>
      )}
      <div class="gk-lines">
        {script.lines.length > 0
          ? script.lines.map((line, index) => <GherkinLine line={line} path={`${prefix}lines.${index}`} />)
          : script.empty && (
              <div class="uc-empty" {...shownAt(`${prefix}empty`)}>
                {translate(script.empty)}
              </div>
            )}
      </div>
    </>
  );
}
