export type Tier = 'low' | 'mid' | 'high';

/** A measure as a bar, its fill coloured by its tier. */
export function Gauge({ percent, tier }: { readonly percent: number; readonly tier: Tier }) {
  return (
    <span class="meter">
      <span class={`meter-fill t-${tier}`} style={`width:${percent}%`}></span>
    </span>
  );
}
