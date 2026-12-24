import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Toaster } from './toaster.service';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-toaster',
  standalone: true,
  template: `
    <div class="toaster" aria-live="polite">
      @for (toast of toaster.toasts(); track toast.id) {
        <div class="toast" [class.success]="toast.status === 'success'" [class.error]="toast.status === 'error'" role="status">
          <span class="text">{{ toast.text }}</span>
        </div>
      }
    </div>
  `,
})
export class ToasterComponent {
  readonly toaster = inject(Toaster);
}
