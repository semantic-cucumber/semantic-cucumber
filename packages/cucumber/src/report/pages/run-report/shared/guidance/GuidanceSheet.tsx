import { useLayoutEffect, useRef } from 'preact/hooks';
import type { GuidanceDestination, GuidanceItem, GuidanceShot, GuidanceSheetView, GuidanceTarget } from './guidance-sheet-view';
import { usePageContext } from '../../../../shell/start/page-context';
import { shownAt } from '../../../../ui/text/shown';
import { Text } from '../../../../ui/components/Text';

/** A card of the home opened: its problem explained, then how to lift it, on the elements the run names. */
export function GuidanceSheet({
  sheet,
  onItem,
  onGo,
  onSheet,
  mountShot,
}: {
  readonly sheet: GuidanceSheetView;
  readonly onItem: (target: GuidanceTarget) => void;
  readonly onGo: (destination: GuidanceDestination) => void;
  readonly onSheet: (sheet: string) => void;
  readonly mountShot?: MountShot;
}) {
  const { translate, translateKey } = usePageContext();
  return (
    <>
      <div class="uc-dlg-head">
        <h2 class="uc-dlg-h">
          <Text said={sheet.title} path="title" />
        </h2>
      </div>
      <section class="guide-sec">
        <h3 class="guide-h">{translateKey('guide.explanation')}</h3>
        <Text tag="p" said={sheet.explanation} path="explanation" markup />
      </section>
      <section class="guide-sec">
        <h3 class="guide-h">{translateKey('guide.resolution')}</h3>
        <Text tag="p" said={sheet.resolution} path="resolution" markup />
        {sheet.items.length > 0 && (
          <ul class="guide-items">
            {sheet.items.map((item, at) => (
              <li>
                <Item item={item} path={`items.${at}`} onItem={onItem} mountShot={mountShot} />
              </li>
            ))}
          </ul>
        )}
        {sheet.go && (
          <button type="button" class="hh-exp-go guide-go" {...shownAt('go.label')} onClick={() => onGo(sheet.go!.to)}>
            {`${translate(sheet.go.label)} →`}
          </button>
        )}
      </section>
      {sheet.others !== undefined && sheet.others.length > 0 && (
        <section class="guide-sec">
          <h3 class="guide-h">{translateKey('guide.otherTestGaps')}</h3>
          <ul class="guide-items">
            {sheet.others.map((other, at) => (
              <li>
                <button type="button" class="guide-item guide-item-opens" onClick={() => onSheet(other.sheet)}>
                  <Text class="guide-item-label" said={other.label} path={`others.${at}.label`} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Item({
  item,
  path,
  onItem,
  mountShot,
}: {
  readonly item: GuidanceItem;
  readonly path: string;
  readonly onItem: (target: GuidanceTarget) => void;
  readonly mountShot: MountShot | undefined;
}) {
  const content = (
    <>
      <Text class="guide-item-label" said={item.label} path={`${path}.label`} />
      {item.detail !== null && <Text class="guide-item-detail" said={item.detail} path={`${path}.detail`} />}
      {item.shots !== undefined && (
        <span class="guide-shots">
          {item.shots.map((shot, at) => (
            <Shot shot={shot} path={`${path}.shots.${at}`} mountShot={mountShot} />
          ))}
        </span>
      )}
    </>
  );
  const target = item.opens;
  return target === null ? (
    <div class="guide-item">{content}</div>
  ) : (
    <button type="button" class="guide-item guide-item-opens" onClick={() => onItem(target)}>
      {content}
    </button>
  );
}

// Absent when the report embeds no replay: an empty frame would look like a broken image.
type MountShot = (holder: HTMLElement, shot: unknown) => void;

// Each image rebuilds a whole page: a sheet listing many of them builds only those scrolled into view.
function Shot({ shot, path, mountShot }: { readonly shot: GuidanceShot; readonly path: string; readonly mountShot: MountShot | undefined }) {
  const holder = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const shown = holder.current;
    if (shown === null || mountShot === undefined) return undefined;
    const lazy = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      lazy.disconnect();
      mountShot(shown, shot.shot);
    });
    lazy.observe(shown);
    return () => lazy.disconnect();
  }, [shot, mountShot]);
  return (
    <span class="guide-shot">
      {mountShot !== undefined && <span class="fe-shot guide-shot-image" ref={holder} />}
    </span>
  );
}
