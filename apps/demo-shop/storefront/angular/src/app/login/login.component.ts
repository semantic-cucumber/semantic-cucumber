import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { signIn } from '../../../../common/src/customers-api';
import { Session } from '../session.service';
import { Toaster } from '../toaster.service';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule],
  template: `
    <section class="card narrow" data-testid="login">
      <h2>Welcome back</h2>
      <p class="lead">Sign in to check out and follow your orders.</p>
      <form class="stacked" (ngSubmit)="submit()">
        <label for="login-email">E-mail</label>
        <input id="login-email" name="email" type="email" autocomplete="username" [(ngModel)]="email" />
        <label for="login-password">Password</label>
        <input id="login-password" name="password" type="password" autocomplete="current-password" [(ngModel)]="password" />
        @if (error(); as message) {
          <p role="alert" class="error" data-testid="login-error">{{ message }}</p>
        }
        <button type="submit" class="primary">Sign in</button>
      </form>
    </section>
  `,
})
export class LoginComponent {
  private readonly session = inject(Session);
  private readonly toaster = inject(Toaster);
  private readonly router = inject(Router);

  email = '';
  password = '';
  readonly error = signal<string | null>(null);

  async submit(): Promise<void> {
    const result = await signIn(this.email, this.password);
    if (!result.ok) {
      this.error.set(result.error);
      return;
    }
    this.session.start(result.body.token);
    this.toaster.success('Welcome back');
    await this.router.navigateByUrl('/products');
  }
}
