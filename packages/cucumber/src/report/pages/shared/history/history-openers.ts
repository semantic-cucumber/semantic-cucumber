/**
 * Lets every opener of the History panel open it: the button under the title, and each gauge on the measure it shows,
 * a gauge answering the keyboard as a button would. Returns what unbinds them.
 */
export function bindHistoryOpeners(page: Document, open: (metric: string | undefined) => void): () => void {
  const button = page.getElementById('historyOpen');
  const openers = [
    ...(button === null ? [] : [{ element: button, metric: undefined }]),
    ...Array.from(page.querySelectorAll<HTMLElement>('.gauge[data-metric]')).map((gauge) => ({
      element: gauge,
      metric: gauge.getAttribute('data-metric') ?? undefined,
    })),
  ];
  const unbinds = openers.map(({ element, metric }) => {
    const onClick = () => open(metric);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        open(metric);
      }
    };
    element.addEventListener('click', onClick);
    if (metric !== undefined) element.addEventListener('keydown', onKey);
    return () => {
      element.removeEventListener('click', onClick);
      element.removeEventListener('keydown', onKey);
    };
  });
  return () => unbinds.forEach((unbind) => unbind());
}
