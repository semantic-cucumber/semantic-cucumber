import type { ComponentChildren } from 'preact';

interface Placed {
  readonly cx: number;
  readonly cy: number;
  readonly color: string;
}

function Stroked({ cx, cy, color, children }: Placed & { readonly children: ComponentChildren }) {
  return (
    <g class="seq-ico" transform={`translate(${cx},${cy})`} stroke={color} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" fill="none">
      {children}
    </g>
  );
}

function Filled({ cx, cy, color, children }: Placed & { readonly children: ComponentChildren }) {
  return (
    <g class="seq-ico" transform={`translate(${cx},${cy})`} fill={color} stroke="none">
      {children}
    </g>
  );
}

/**
 * A participant's pictogram, centred on its head: a mail is an envelope and an event a point with its waves, the
 * shapes of the Box, so that a mail is never taken for a Kafka event.
 */
export function ParticipantIcon(props: Placed & { readonly kind: string }) {
  const { kind, ...placed } = props;
  if (kind === 'actor')
    return (
      <>
        <Filled {...placed}>
          <circle cx="0" cy="-4" r="3" />
        </Filled>
        <Stroked {...placed}>
          <path d="M-5.5 6 c0 -4 2.5 -5.5 5.5 -5.5 c3 0 5.5 1.5 5.5 5.5" />
        </Stroked>
      </>
    );
  if (kind === 'db')
    return (
      <Stroked {...placed}>
        <ellipse cx="0" cy="-4.5" rx="6" ry="2.2" />
        <path d="M-6 -4.5 v9 c0 1.2 2.7 2.2 6 2.2 s6 -1 6 -2.2 v-9" />
        <path d="M-6 0 c0 1.2 2.7 2.2 6 2.2 s6 -1 6 -2.2" />
      </Stroked>
    );
  if (kind === 'api')
    return (
      <Filled {...placed}>
        <ellipse cx="0" cy="3" rx="8" ry="3.4" />
        <circle cx="-3" cy="-1" r="3.2" />
        <circle cx="3" cy="-2" r="4" />
      </Filled>
    );
  if (kind === 'mail')
    return (
      <Stroked {...placed}>
        <rect x="-7" y="-5" width="14" height="10" rx="1.6" />
        <path d="M-7 -4 L0 1 L7 -4" />
      </Stroked>
    );
  if (kind === 'bus')
    return (
      <>
        <Filled {...placed}>
          <circle cx="0" cy="0" r="1.5" />
        </Filled>
        <Stroked {...placed}>
          <path d="M-3 -3 a4.2 4.2 0 0 0 0 6" />
          <path d="M3 -3 a4.2 4.2 0 0 1 0 6" />
        </Stroked>
      </>
    );
  if (kind === 'sut')
    return (
      <>
        <Stroked {...placed}>
          <rect x="-6.5" y="-6" width="13" height="5" rx="1.4" />
          <rect x="-6.5" y="1" width="13" height="5" rx="1.4" />
        </Stroked>
        <Filled {...placed}>
          <circle cx="-3.8" cy="-3.5" r="0.8" />
          <circle cx="-3.8" cy="3.5" r="0.8" />
        </Filled>
      </>
    );
  return (
    <Stroked {...placed}>
      <rect x="-5.5" y="-5.5" width="11" height="11" rx="2.2" />
    </Stroked>
  );
}

/** Two lifelines and the exchange between them: the setup guide's emblem. */
export function SetupIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 3v18M19 3v18" />
      <path d="M5 8h12m-2.5-2.5L17 8l-2.5 2.5" />
      <path d="M19 15H7m2.5-2.5L7 15l2.5 2.5" stroke-dasharray="2 2" />
    </svg>
  );
}

/** The point of an arrow at (x, y), towards the right or the left. */
export function ArrowHead({ x, y, toward, color }: { readonly x: number; readonly y: number; readonly toward: 'right' | 'left'; readonly color: string }) {
  const back = toward === 'right' ? -8 : 8;
  return <path d={`M${x} ${y} l${back} -4 v8 z`} fill={color} />;
}
