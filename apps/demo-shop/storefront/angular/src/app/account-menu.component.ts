import { ChangeDetectionStrategy, Component, computed, ElementRef, HostListener, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { accountMenuEntries } from '../../../common/src/account-menu';
import type { SignedIn } from '../../../common/src/session';
import { Session } from './session.service';
import { Toaster } from './toaster.service';

/** Who is signed in, as a button that opens the menu of their account. */
@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'div.account-menu',
  standalone: true,
  imports: [RouterLink],
  template: `
    <button type="button" class="identity" data-testid="signed-in-as" [attr.data-initial]="signedIn().email.charAt(0)" aria-haspopup="menu"
      [attr.aria-expanded]="open()" aria-controls="account-menu" (click)="open.set(!open())">{{ signedIn().email }}</button>
    @if (open()) {
      <ul id="account-menu" role="menu" class="menu-popup" aria-label="Your account">
        @for (entry of entries(); track entry.href) {
          <li role="none"><a role="menuitem" [routerLink]="entry.href" (click)="open.set(false)">{{ entry.label }}</a></li>
        }
        <li role="separator"></li>
        <li role="none"><button type="button" role="menuitem" (click)="signOut()">Sign out</button></li>
      </ul>
    }
  `,
})
export class AccountMenuComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly session = inject(Session);
  private readonly toaster = inject(Toaster);
  private readonly router = inject(Router);

  readonly signedIn = input.required<SignedIn>();
  readonly open = signal(false);
  readonly entries = computed(() => accountMenuEntries(this.signedIn()));

  @HostListener('document:click', ['$event'])
  closeFromOutside(event: MouseEvent): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.open.set(false);
  }

  @HostListener('document:keydown.escape')
  closeOnEscape(): void {
    if (!this.open()) return;
    this.open.set(false);
    this.host.nativeElement.querySelector<HTMLElement>('.identity')?.focus();
  }

  async signOut(): Promise<void> {
    this.open.set(false);
    this.session.end();
    this.toaster.info('Signed out');
    await this.router.navigateByUrl('/');
  }
}
