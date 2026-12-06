import type { ComponentChildren } from 'preact';
import type { HomeGauge, LastRun } from './home-header-view';
import { usePageContext } from '../../../../../shell/start/page-context';
import { Gauge, type Tier } from '../../../../../ui/components/Gauge';
import { Moment } from '../../../../../ui/components/Moment';
import { shownAt } from '../../../../../ui/text/shown';
import { Text } from '../../../../../ui/components/Text';

const GAUGE_LABELS = { cases: 'home.stat.cases', routes: 'home.stat.routes', quality: 'home.stat.quality' } as const;

/** A gauge of the home: a measure, its figure and its bar; clicked, it opens what it measures. The last run only says. */
export function GaugeStat({
  gauge,
  path,
  explained,
  onOpen,
}: {
  readonly gauge: HomeGauge;
  readonly path: string;
  readonly explained: string | null;
  readonly onOpen: (kind: string) => void;
}) {
  const { translateKey, translate } = usePageContext();
  if (gauge.kind === 'lastRun') return <LastRunStat run={gauge.run} path={path} />;
  if (gauge.kind === 'semantic') {
    return (
      <Stat
        kind="complete"
        extra=" hh-stat-complete"
        label={translateKey('home.stat.complete')}
        tier={gauge.tier}
        active={explained === 'complete'}
        onOpen={onOpen}
      >
        <div class="hh-val">
          <span class={`hh-pct t-${gauge.tier}`} {...shownAt(`${path}.semantic`, `${path}.total`)}>{`${gauge.semantic}/${gauge.total}`}</span>
          <Text class="hh-frac" said={gauge.incomplete} path={`${path}.incomplete`} />
        </div>
        <Gauge percent={gauge.barPercent} tier={gauge.tier} />
      </Stat>
    );
  }
  const fraction = 'fraction' in gauge ? gauge.fraction : null;
  const gap = 'gap' in gauge ? gauge.gap.map(translate).join(' · ') : '';
  return (
    <Stat kind={gauge.kind} extra="" label={translateKey(GAUGE_LABELS[gauge.kind])} tier={gauge.tier} active={explained === gauge.kind} onOpen={onOpen}>
      <div class="hh-val">
        <span class={`hh-pct t-${gauge.tier}`} {...shownAt(`${path}.percent`)}>{translate({ key: 'percent.shown', params: { percent: gauge.percent } })}</span>
        {fraction && <Text class="hh-frac" said={fraction} path={`${path}.fraction`} />}
      </div>
      <Gauge percent={gauge.percent} tier={gauge.tier} />
      {gap && (
        <span class="hh-note" {...shownAt(`${path}.gap`)}>
          {gap}
        </span>
      )}
    </Stat>
  );
}

function Stat(props: { kind: string; extra: string; label: string; tier: Tier; active: boolean; onOpen: (kind: string) => void; children: ComponentChildren }) {
  return (
    <button type="button" class={`hh-stat${props.extra}${props.active ? ' active' : ''}`} data-exp={props.kind} onClick={() => props.onOpen(props.kind)}>
      <div class="hh-label">
        <span class={`hh-dot dot-${props.tier}`}></span>
        {props.label}
      </div>
      {props.children}
    </button>
  );
}

function LastRunStat({ run, path }: { readonly run: LastRun | null; readonly path: string }) {
  const { translateKey, translate } = usePageContext();
  const head = (
    <div class="hh-label">
      <span class="hh-dot hh-dot-git"></span>
      {translateKey('home.stat.lastRun')}
      {run?.stacks !== undefined && (
        <span class="hh-run-stacks" {...shownAt(`${path}.run.stacks`)}>
          {translate({ key: 'home.stat.lastRunStacks', params: { count: run.stacks } })}
        </span>
      )}
    </div>
  );
  if (!run) {
    return (
      <div class="hh-stat hh-stat-run">
        {head}
        <div class="hh-val">
          <span class="hh-pct hh-pct-git">—</span>
        </div>
        <span class="hh-note">{translateKey('home.stat.noRun')}</span>
      </div>
    );
  }
  const Tile = run.opens === null ? 'div' : 'a';
  return (
    <Tile class="hh-stat hh-stat-run" {...(run.opens === null ? {} : { href: run.opens.href })}>
      {head}
      <div class="hh-val">
        <span class={`hh-pct hh-pct-git${run.failing ? ' hh-pct-fail' : ''}`} {...shownAt(`${path}.run.passed`, `${path}.run.total`)}>{`${run.passed}/${run.total}`}</span>
        {run.endedAt ? <Moment at={run.endedAt} path={`${path}.run.endedAt`} class="hh-frac" /> : null}
      </div>
      <span class="hh-note hh-run-line">
        {run.statuses.map((status, at) => (
          <>
            {at > 0 && ' · '}
            <span {...(status.failure ? { class: 'hh-run-fail' } : {})} {...shownAt(`${path}.run.statuses.${at}.said`)}>
              {translate(status.said)}
            </span>
          </>
        ))}
      </span>
      {run.opens?.go != null && (
        <span class="hh-run-go" {...shownAt(`${path}.run.opens.go`)}>
          {translate(run.opens.go)} →
        </span>
      )}
    </Tile>
  );
}
