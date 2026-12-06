import { projectMark } from '../../ui/components/project-mark';
import { usePageContext } from '../../shell/start/page-context';
import type { ServerTile, TileDrawing } from './server-home-view';
import { sentencePartsOf } from './tile-sentence';
import { ProjectMark } from '../../ui/components/ProjectMark';
import { shownAt } from '../../ui/text/shown';
import { Sparkline } from '../../ui/components/Sparkline';

/** What draws a tile's move: its curve, the scenarios that fail, or its last run. */
function TileDrawingOf({ drawing, path }: { readonly drawing: TileDrawing; readonly path: string }) {
  const { translate } = usePageContext();
  if (drawing.kind === 'curve') return <Sparkline values={drawing.values} width={220} height={34} />;
  if (drawing.kind === 'last')
    return (
      <span class="pt-stale" {...shownAt(`${path}.text`)}>
        {translate(drawing.text)}
      </span>
    );
  return (
    <span class="pt-fails">
      {drawing.named.map((name, index) => (
        <span {...shownAt(`${path}.named.${index}`)}>{name}</span>
      ))}
      {drawing.more === null ? null : (
        <span class="more" {...shownAt(`${path}.more`)}>
          {translate(drawing.more)}
        </span>
      )}
    </span>
  );
}

/** A project's tile: its mark and name, one figure, the sentence that says it, and what draws it. */
export function ProjectTile({ tile, path }: { readonly tile: ServerTile; readonly path: string }) {
  const { translate } = usePageContext();
  const body = (
    <>
      <span class="pt-head">
        <ProjectMark mark={projectMark(tile.name, tile.path)} />
        <span class="pt-title">
          <span class="pt-name" {...shownAt(`${path}.name`)}>
            {tile.name}
          </span>
          {tile.application === undefined ? null : (
            <span class="pt-app" {...shownAt(`${path}.application`)}>
              {tile.application}
            </span>
          )}
        </span>
      </span>
      <span class="pt-figure" {...shownAt(`${path}.figure`)}>
        {translate(tile.figure)}
        <small {...shownAt(`${path}.unit`)}>{translate(tile.unit)}</small>
      </span>
      <span class="pt-say" {...shownAt(`${path}.sentence`)}>
        {sentencePartsOf(tile.sentence, translate).map((part) => (part.bold === true ? <b>{part.text}</b> : part.text))}
      </span>
      {tile.drawing === null ? null : <TileDrawingOf drawing={tile.drawing} path={`${path}.drawing`} />}
      <span class="pt-go" {...shownAt(`${path}.open`)}>
        {translate(tile.open)}
        <span aria-hidden="true">→</span>
      </span>
    </>
  );
  const kind = `pt${tile.tone === '' ? '' : ` ${tile.tone}`}`;
  return tile.href === undefined ? (
    <div class={kind}>{body}</div>
  ) : (
    <a class={kind} href={tile.href}>
      {body}
    </a>
  );
}
