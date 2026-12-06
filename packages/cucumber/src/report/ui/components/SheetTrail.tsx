import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';

/** Where a sheet's trail leads out of the sheet: the label of its button, and what it does once the sheet is closed. */
export interface TrailLeave {
  readonly label: string;
  readonly go: () => void;
}

/**
 * A level a sheet's trail went down to: its label, the way out of the sheet it offers, and what it shows, lent by the
 * page (a scenario's detail, the explorer's Box) and given back when the trail leaves it, or drawn by components.
 */
export interface TrailLevel {
  readonly label: string;
  readonly leave: TrailLeave | null;
  readonly lend?: (place: Element) => (() => void) | null | undefined;
  readonly draw?: () => ComponentChildren;
}

/** A sheet's trail: the label of where it started, the levels gone down to, and whether its crumbs were ever drawn. */
export interface TrailState {
  readonly rootLabel: string;
  readonly levels: readonly (TrailLevel & { readonly id: number })[];
  readonly drawn: boolean;
  readonly next: number;
}

const NO_TRAIL: TrailState = { rootLabel: '', levels: [], drawn: false, next: 0 };

/** Down one level, the start named by where the descent came from: every level of a sheet comes from its subject. */
function trailDown(trail: TrailState, level: TrailLevel, from: string): TrailState {
  return {
    rootLabel: from,
    levels: [...trail.levels, { ...level, id: trail.next }],
    drawn: true,
    next: trail.next + 1,
  };
}

/** Back up to `depth` levels, the start's label kept for the crumbs. */
function trailBackTo(trail: TrailState, depth: number): TrailState {
  return { ...trail, levels: trail.levels.slice(0, depth), drawn: true };
}

/**
 * A sheet's trail, as the sheet holds it: down a level, back to one, out of the sheet. Back at its start when the sheet
 * closes; the sheet is marked deep while a level shows.
 */
export function useSheetTrail(dialog: () => HTMLDialogElement | null | undefined) {
  const [trail, setTrail] = useState<TrailState>(NO_TRAIL);
  const backTo = (depth: number) => setTrail((now) => trailBackTo(now, depth));
  useLayoutEffect(() => {
    dialog()?.classList.toggle('trail-deep', trail.levels.length > 0);
  }, [trail]);
  useLayoutEffect(() => {
    const sheet = dialog();
    if (!sheet) return undefined;
    const atStart = () => backTo(0);
    sheet.addEventListener('close', atStart);
    return () => sheet.removeEventListener('close', atStart);
  }, []);
  return {
    trail,
    deep: trail.levels.length > 0,
    down: (level: TrailLevel, from: string) => setTrail((now) => trailDown(now, level, from)),
    backTo,
    // Given back before the sheet closes: the close event comes later, and would undo where `go` leads.
    leave: (way: TrailLeave) => {
      backTo(0);
      dialog()?.close();
      way.go();
    },
  };
}

/**
 * The crumbs of a sheet's trail, as the page wrote them: every level but the last a step back, the last named, the way
 * out of the sheet; hidden at the start, where they name the start alone.
 */
export function TrailCrumbs({
  trail,
  onBack,
  onLeave,
}: {
  readonly trail: TrailState;
  readonly onBack: (depth: number) => void;
  readonly onLeave: (leave: TrailLeave) => void;
}) {
  const last = trail.levels[trail.levels.length - 1];
  const labels = [trail.rootLabel, ...trail.levels.map((level) => level.label)];
  return (
    <nav class="trail-crumbs" hidden={last === undefined}>
      {trail.drawn &&
        labels.map((label, depth) => (
          <>
            {depth > 0 && <span class="trail-sep">›</span>}
            {depth < trail.levels.length ? (
              <button type="button" class="trail-step" data-depth={depth} onClick={() => onBack(depth)}>
                {label}
              </button>
            ) : (
              <span class="trail-here">{label}</span>
            )}
          </>
        ))}
      {last?.leave && (
        <button type="button" class="trail-leave" onClick={() => onLeave(last.leave!)}>
          {last.leave.label}
        </button>
      )}
    </nav>
  );
}

/** The levels of a sheet's trail, after its root: the last one shown, the others kept as they were, hidden. */
export function TrailLevels({ trail }: { readonly trail: TrailState }) {
  const last = trail.levels[trail.levels.length - 1];
  return (
    <>
      {trail.levels.map((level) =>
        level.lend ? <LentLevel key={level.id} level={level} shown={level === last} /> : <DrawnLevel key={level.id} level={level} shown={level === last} />,
      )}
    </>
  );
}

// What the page moves in stays: the place is drawn once, its visibility set by hand.
function LentLevel({ level, shown }: { readonly level: TrailLevel; readonly shown: boolean }) {
  const place = useRef<HTMLDivElement>(null);
  const drawn = useMemo(() => <div class="trail-level" ref={place}></div>, []);
  useLayoutEffect(() => {
    const giveBack = level.lend!(place.current!);
    return () => giveBack?.();
  }, []);
  useLayoutEffect(() => {
    place.current!.hidden = !shown;
  }, [shown]);
  return drawn;
}

function DrawnLevel({ level, shown }: { readonly level: TrailLevel; readonly shown: boolean }) {
  return (
    <div class="trail-level" hidden={!shown}>
      {level.draw!()}
    </div>
  );
}
