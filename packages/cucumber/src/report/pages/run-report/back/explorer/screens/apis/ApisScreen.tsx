import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { usePageContext } from '../../../../../../shell/start/page-context';
import { apisInputOf, apisScreenOf, type ApiMode } from './api-view';
import type { ReportModel } from '../../../../../../../model/judgements/project/model';
import { samplesViewOf } from '../scenario/payload/payload-view';
import { switchClass } from '../../../../../../ui/components/switch-class';
import { ApiDetail } from './ApiDetail';
import { ApiList } from './ApiList';
import { useOpenComparison } from './open-comparison';

/** The APIs view, fed by the model the page holds: its list and its detail computed again for each mode and endpoint chosen. */
export function ApisScreen({ view: model }: { readonly view: ReportModel }) {
  const { translateKey } = usePageContext();
  const input = useMemo(() => apisInputOf(model), [model]);
  const [mode, chooseMode] = useState<ApiMode>('query');
  const [modesChosen, rememberMode] = useState<readonly ApiMode[]>(['query']);
  const [chosen, choose] = useState<string | null>(null);
  const first = useRef<HTMLDivElement>(null);
  const screen = useMemo(() => apisScreenOf(input, mode, chosen, samplesViewOf), [input, mode, chosen]);
  useLayoutEffect(() => {
    const container = first.current?.parentElement;
    if (container) Object.assign(container, { shownView: screen });
  });
  const switchTo = (next: ApiMode) => {
    chooseMode(next);
    choose(null);
    if (!modesChosen.includes(next)) rememberMode([...modesChosen, next]);
  };
  const compare = useOpenComparison();
  return (
    <>
      <div class="view-head" ref={first}>
        <div>
          <h2 class="view-title" data-i18n="explore.apis.title">
            {translateKey('explore.apis.title')}
          </h2>
          <p class="view-lede" data-i18n="explore.apis.sub">
            {translateKey('explore.apis.sub')}
          </p>
        </div>
        <div class="view-filter">
          <div class="actor-seg" id="apiModeSwitch">
            <button data-mode="query" class={switchClass(mode === 'query', modesChosen.includes('query'))} onClick={() => switchTo('query')}>
              <svg viewBox="0 0 16 16">
                <path d="M11 4H3M3 4l3-2M3 4l3 2" />
                <path d="M5 12h8M13 12l-3-2M13 12l-3 2" />
              </svg>
              <span data-i18n="explore.apis.queries">{translateKey('explore.apis.queries')}</span>
            </button>
            <button data-mode="command" class={switchClass(mode === 'command', modesChosen.includes('command'))} onClick={() => switchTo('command')}>
              <svg viewBox="0 0 16 16">
                <path d="M5 4h8M13 4l-3-2M13 4l-3 2" />
                <path d="M11 12H3M3 12l3-2M3 12l3 2" />
              </svg>
              <span data-i18n="explore.apis.commands">{translateKey('explore.apis.commands')}</span>
            </button>
          </div>
        </div>
      </div>
      <div class="api-view">
        <ApiList list={screen.list} onChoose={choose} />
        <ApiDetail detail={screen.detail} onCompare={compare} />
      </div>
    </>
  );
}
