import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { starsLabel, starsOf } from '../../../../common/src/reviews-api';

/** A rating drawn in stars, read out in words. */
@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'span.stars',
  standalone: true,
  host: { role: 'img', '[attr.aria-label]': 'label()' },
  template: `{{ drawn().filled }}@if (drawn().empty) {<s>{{ drawn().empty }}</s>}`,
})
export class StarsComponent {
  readonly rating = input.required<number>();
  readonly drawn = computed(() => starsOf(this.rating()));
  readonly label = computed(() => starsLabel(this.rating()));
}
