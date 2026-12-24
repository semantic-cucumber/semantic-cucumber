import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-not-found',
  standalone: true,
  imports: [RouterLink],
  template: `
    <section class="card notice" data-testid="not-found" data-code="404">
      <h2>Page not found</h2>
      <p>There is nothing at this address.</p>
      <a routerLink="/">Back to the home page</a>
    </section>
  `,
})
export class NotFoundComponent {}
