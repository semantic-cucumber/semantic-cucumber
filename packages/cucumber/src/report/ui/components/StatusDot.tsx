const DOTS = {
  passed: 'st-pass',
  failed: 'st-fail',
  other: 'st-other',
} as const;

/** A scenario's status, as a dot: passed, failed, or anything else. */
export function StatusDot({ status }: { readonly status: keyof typeof DOTS }) {
  return <span class={`scn-dot ${DOTS[status]}`}></span>;
}
