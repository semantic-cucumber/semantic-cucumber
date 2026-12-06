import type { Ref } from 'preact';
import type { SequenceRowShown, SequenceScreen } from './sequence-screen-view';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import { shownAt } from '../../../../../../../ui/text/shown';
import { ArrowHead, ParticipantIcon } from './SequenceIcons';
import {
  colorOfCategory,
  columnX,
  diagramHeight,
  diagramWidth,
  FLOW_TOP,
  HEAD_HEIGHT,
  HEAD_TOP,
  labelRoom,
  LIFE_TOP,
  ROW_HEIGHT,
  truncated,
} from './sequence-layout';

type Diagram = Extract<SequenceScreen, { kind: 'diagram' }>;

/** What a click on an exchange or a technical call opens: its row, or its technical call, by rank. */
export interface DetailOpener {
  readonly row: (index: number) => void;
  readonly technical: (index: number) => void;
}

function Participant({
  participant,
  index,
  height,
}: {
  readonly participant: Diagram['participants'][number];
  readonly index: number;
  readonly height: number;
}) {
  const { translate } = usePageContext();
  const x = columnX(index);
  const centre = participant.kind === 'sut';
  const label = translate(participant.label);
  return (
    <>
      <line class="seq-life" x1={x} y1={LIFE_TOP} x2={x} y2={height - 12} />
      <g class={`seq-head${centre ? ' seq-head-sut' : ''}`}>
        <rect x={x - 90} y={HEAD_TOP} width="180" height={HEAD_HEIGHT} rx="7" />
        <ParticipantIcon kind={participant.kind} cx={x} cy={HEAD_TOP + 15} color={centre ? 'var(--brand)' : 'var(--muted)'} />
        <text x={x} y={HEAD_TOP + 38} text-anchor="middle" {...shownAt(`participants.${index}.label`)} data-shown-as="truncated">
          {truncated(label, 24)}
          <title {...shownAt(`participants.${index}.label`)}>{label}</title>
        </text>
      </g>
    </>
  );
}

/** One exchange: a call and its dashed answer, a call alone, an answer alone, or a step of the application itself. */
function Exchange({
  row,
  index,
  width,
  onOpen,
}: {
  readonly row: SequenceRowShown;
  readonly index: number;
  readonly width: number;
  readonly onOpen: () => void;
}) {
  const { translate } = usePageContext();
  const rowY = FLOW_TOP + index * ROW_HEIGHT;
  const y = rowY + 22;
  const answerY = y + 18;
  const color = colorOfCategory(row.category);
  const fromX = columnX(row.from);
  const toX = columnX(row.to);
  const room = labelRoom(fromX, toX);
  const path = `rows.${index}.label`;
  const marks = { ...shownAt(`${path}.text`), 'data-shown-as': 'truncated' };
  const tip = <title {...shownAt(`${path}.title`)}>{translate(row.label.title)}</title>;
  const toward = toX > fromX ? 'right' : 'left';
  const back = toward === 'right' ? 'left' : 'right';
  const label = (
    <text class={`seq-lbl${row.label.silent ? ' seq-lbl-silent' : ''}`} x={(fromX + toX) / 2} y={y - 6} text-anchor="middle" {...marks}>
      {truncated(row.label.text, room)}
      {tip}
    </text>
  );
  const stroke = `stroke:${color}`;
  return (
    <g class="seq-hit" data-i={index} onClick={onOpen}>
      <rect x="0" y={rowY} width={width} height={ROW_HEIGHT} fill="transparent" />
      {row.kind === 'self' ? (
        <>
          <path class="seq-msg" style={stroke} d={`M${fromX} ${y} h44 v16 h-44`} fill="none" />
          <ArrowHead x={fromX} y={y + 16} toward="left" color={color} />
          <text class="seq-lbl" x={fromX + 52} y={y - 3} {...marks}>
            {truncated(row.label.text, 30)}
            {tip}
          </text>
        </>
      ) : row.kind === 'roundtrip' ? (
        <>
          <line class="seq-msg" style={stroke} x1={fromX} y1={y} x2={toX} y2={y} />
          <ArrowHead x={toX} y={y} toward={toward} color={color} />
          {label}
          <line class="seq-ret" style={stroke} x1={toX} y1={answerY} x2={fromX} y2={answerY} />
          <ArrowHead x={fromX} y={answerY} toward={back} color={color} />
        </>
      ) : row.kind === 'call' || row.kind === 'oneway' ? (
        <>
          <line class="seq-msg" style={stroke} x1={fromX} y1={y} x2={toX} y2={y} />
          <ArrowHead x={toX} y={y} toward={toward} color={color} />
          {label}
        </>
      ) : (
        <>
          <line class="seq-ret" style={stroke} x1={toX} y1={y} x2={fromX} y2={y} />
          <ArrowHead x={fromX} y={y} toward={fromX > toX ? 'right' : 'left'} color={color} />
          <text class={`seq-lbl seq-lbl-ret${row.label.tone === null ? '' : ` http-${row.label.tone}`}`} x={(fromX + toX) / 2} y={y - 6} text-anchor="middle" {...marks}>
            {truncated(row.label.text, room)}
            {tip}
          </text>
        </>
      )}
    </g>
  );
}

/**
 * A true sequence diagram: the actor that triggers, the application tested and each dependency as lifelines, time
 * flowing down in the order of the application's clock, each exchange an arrow with its dashed answer. A click opens
 * what was measured.
 */
export function SequenceDiagram({ screen, open, rootRef }: { readonly screen: Diagram; readonly open: DetailOpener; readonly rootRef: Ref<HTMLElement> }) {
  const { translate } = usePageContext();
  const width = diagramWidth(screen.participants.length);
  const height = diagramHeight(screen.rows.length);
  return (
    <div class="seq-view" ref={rootRef as Ref<HTMLDivElement>}>
      <svg class="seq-svg" viewBox={`0 0 ${width} ${height}`} width={width} height={height} font-family="inherit">
        {screen.participants.map((participant, index) => (
          <Participant participant={participant} index={index} height={height} />
        ))}
        {screen.rows.map((row, index) => (
          <Exchange row={row} index={index} width={width} onOpen={() => open.row(index)} />
        ))}
      </svg>
      <p class="seq-foot muted" {...shownAt('foot')}>
        {translate(screen.foot)}
      </p>
      {screen.technical === null ? null : (
        <details class="seq-tech">
          <summary {...shownAt('technical.summary')}>{translate(screen.technical.summary)}</summary>
          <ul>
            {screen.technical.items.map((item, index) => (
              <li class="seq-tech-item" data-ti={index} {...shownAt(`technical.items.${index}.name`)} onClick={() => open.technical(index)}>
                {`${item.name} `}
                <span class="muted" {...shownAt(`technical.items.${index}.path`)}>
                  {item.path}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
