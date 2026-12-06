interface Span {
  readonly left: number;
  readonly right: number;
}

/** The cards a Box holds beyond the visible width, to the right: what a reader cannot tell is there. */
export function cardsBeyond(cards: readonly Span[], visibleRight: number): number {
  return cards.filter((card) => card.right > visibleRight + 1).length;
}

/** The scale that fits the whole Box in its frame; never above its real size. */
export function fitScale(contentWidth: number, frameWidth: number): number {
  return contentWidth <= frameWidth || contentWidth === 0 ? 1 : Math.floor((frameWidth / contentWidth) * 100) / 100;
}
