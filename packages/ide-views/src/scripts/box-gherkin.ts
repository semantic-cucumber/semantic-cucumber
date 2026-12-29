import { findById } from './dom-element';

export function toggleGherkinOnCore(): void {
  document.addEventListener('click', (event) => {
    const target = event.target as Element;
    if (!target.closest('#core') || target.closest('a')) return;
    const gherkin = findById('gherkin');
    if (gherkin) gherkin.hidden = !gherkin.hidden;
  });
}
