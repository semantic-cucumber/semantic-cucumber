import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

// 401: the remedy exists, so the page links to it.
@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-unauthorized',
  standalone: true,
  imports: [RouterLink],
  template: `
    <section class="card notice" data-testid="unauthorized" data-code="401">
      <h2>Sign-in required</h2>
      <p>Sign in to see this page.</p>
      <a class="cta" routerLink="/login">Sign in to continue</a>
    </section>
  `,
})
export class UnauthorizedComponent {}
