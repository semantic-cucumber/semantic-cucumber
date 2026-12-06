/** The thin bar of the explorer sticks right under the report's, whatever height that one takes. */
export function followTopbarHeight(document: Document, window: Window): void {
  const topbar = document.querySelector<HTMLElement>('header.topbar');
  if (topbar === null) return;
  const keep = () => document.documentElement.style.setProperty('--topbar-height', `${topbar.offsetHeight}px`);
  keep();
  window.addEventListener('resize', keep);
}
