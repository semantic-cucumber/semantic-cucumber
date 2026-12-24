import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

// 403: no remedy as this person, so no sign-in link.
@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-forbidden',
  standalone: true,
  imports: [RouterLink],
  template: `
    <section class="card notice" data-testid="forbidden" data-code="403">
      <h2>Access denied</h2>
      <p>Catalog management is reserved to merchandisers.</p>
      <a routerLink="/products">Back to the catalog</a>
    </section>
  `,
})
export class ForbiddenComponent {}
