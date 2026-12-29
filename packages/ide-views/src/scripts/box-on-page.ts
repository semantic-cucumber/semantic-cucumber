import { toggleGherkinOnCore } from './box-gherkin';
import { scrollBoxByHand } from './box-panning';
import { drawBox } from './box-wires';

export function startBox(): void {
  new ResizeObserver(drawBox).observe(document.body);
  drawBox();
  scrollBoxByHand();
  toggleGherkinOnCore();
}
