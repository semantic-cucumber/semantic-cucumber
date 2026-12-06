import type { ProgressBar } from './run-progress-state';

/** The bar of a run: a segment per phase, sized by its usual duration; its caption and the time left once said. */
export function RunProgress({ bar }: { readonly bar: ProgressBar }) {
  return (
    <div class="progress" id="runProgress" hidden={!bar.shown}>
      <div class="bar">
        {bar.segments.map((segment) => (
          <div
            class={`segment${segment.pulse ? ' pulse' : ''}${segment.ended === null ? '' : ` ${segment.ended}`}`}
            data-phase={segment.phase}
            style={{ flexGrow: String(segment.share) }}
          >
            <div class="fill" style={segment.width === null ? undefined : { width: segment.width }}></div>
          </div>
        ))}
      </div>
      <div class="progress-caption">
        <span class="progress-phase" {...(bar.said === null ? {} : { 'data-shown': 'live.progress.caption' })}>
          {bar.said?.caption ?? ''}
        </span>
        <span class="progress-left" {...(bar.said === null ? {} : { 'data-shown': 'live.progress.left' })}>
          {bar.said?.left ?? ''}
        </span>
      </div>
    </div>
  );
}
