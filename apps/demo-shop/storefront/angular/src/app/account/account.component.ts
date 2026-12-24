import { ChangeDetectionStrategy, Component, HostListener, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { addAddress, closeAccount, formatAddress, makeDefaultAddress, myProfile, withDefault, type Address, type Profile } from '../../../../common/src/customers-api';
import { Session } from '../session.service';
import { Toaster } from '../toaster.service';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-account',
  standalone: true,
  imports: [FormsModule],
  template: `
    <section class="card" data-testid="account">
      <h2>Your account</h2>
      <p data-testid="signed-in">Signed in as <span class="email">{{ session.signedIn()?.email }}</span></p>
      @if (profile(); as shown) {
        <p data-testid="profile">Name: <span class="name">{{ shown.name }}</span></p>
        <h3>Addresses</h3>
        <ul class="rows">
          @for (address of addresses(); track address.id) {
            <li data-testid="address-row">
              <span class="line name">{{ written(address) }}</span>
              <span class="preference">{{ address.preference === 'DEFAULT' ? 'Default' : 'Other' }}</span>
              @if (address.preference !== 'DEFAULT') {
                <button type="button" class="secondary" [attr.aria-label]="'Make ' + written(address) + ' the default'" (click)="makeDefault(address)">Make default</button>
              }
            </li>
          }
        </ul>
      }
      @if (failed()) {
        <p role="alert" class="error" data-testid="profile-error">Your profile could not be loaded.</p>
      }
      <div class="actions">
        <button type="button" class="secondary" (click)="adding.set(true)">Add an address</button>
        <button type="button" class="secondary" (click)="signOut()">Sign out</button>
        <button type="button" class="secondary" (click)="closing.set(true)">Close my account</button>
      </div>
    </section>
    @if (adding()) {
      <div class="backdrop">
        <div role="dialog" aria-modal="true" aria-labelledby="address-title" class="dialog">
          <h3 id="address-title">New address</h3>
          <form class="stacked" (ngSubmit)="add()">
            <label for="address-line">Street</label>
            <input id="address-line" name="line" [(ngModel)]="line" />
            <label for="address-postal-code">Postal code</label>
            <input id="address-postal-code" name="postalCode" [(ngModel)]="postalCode" />
            <label for="address-city">City</label>
            <input id="address-city" name="city" [(ngModel)]="city" />
            <div class="actions">
              <button type="submit" class="primary">Save</button>
              <button type="button" class="secondary" (click)="adding.set(false)">Cancel</button>
            </div>
          </form>
        </div>
      </div>
    }
    @if (closing()) {
      <div class="backdrop">
        <div role="dialog" aria-modal="true" aria-labelledby="close-title" class="dialog">
          <h3 id="close-title">Close your account?</h3>
          <p>Your addresses are deleted and you are signed out.</p>
          <div class="actions">
            <button type="button" class="primary" (click)="close()">Yes, close it</button>
            <button type="button" class="secondary" (click)="closing.set(false)">Keep it</button>
          </div>
        </div>
      </div>
    }
  `,
})
export class AccountComponent implements OnInit {
  readonly session = inject(Session);
  private readonly toaster = inject(Toaster);
  private readonly router = inject(Router);

  readonly profile = signal<Profile | null>(null);
  readonly addresses = signal<readonly Address[]>([]);
  readonly failed = signal(false);
  readonly adding = signal(false);
  readonly closing = signal(false);
  line = '';
  postalCode = '';
  city = '';

  async ngOnInit(): Promise<void> {
    const result = await myProfile(this.session.token());
    this.failed.set(!result.ok);
    if (!result.ok) return;
    this.profile.set(result.body);
    this.addresses.set(result.body.addresses);
  }

  @HostListener('document:keydown.escape')
  dismiss(): void {
    this.adding.set(false);
    this.closing.set(false);
  }

  async add(): Promise<void> {
    const address = { line: this.line, postalCode: this.postalCode, city: this.city };
    const result = await addAddress(this.session.token(), address);
    if (!result.ok) {
      this.toaster.error('The address could not be added');
      return;
    }
    this.addresses.update((current) => [...current, { ...address, id: result.body.id, preference: result.body.preference }]);
    this.adding.set(false);
    this.toaster.success('Address added');
  }

  async makeDefault(address: Address): Promise<void> {
    const result = await makeDefaultAddress(this.session.token(), address.id);
    if (!result.ok) {
      this.toaster.error('The default address could not be changed');
      return;
    }
    this.addresses.update((current) => withDefault(current, address.id));
    this.toaster.success('Default address changed');
  }

  async signOut(): Promise<void> {
    this.session.end();
    this.toaster.info('Signed out');
    await this.router.navigateByUrl('/');
  }

  async close(): Promise<void> {
    const result = await closeAccount(this.session.token());
    this.closing.set(false);
    if (!result.ok) {
      this.toaster.error('The account could not be closed');
      return;
    }
    this.session.end();
    this.toaster.info('Your account is closed');
    await this.router.navigateByUrl('/');
  }

  written(address: Address): string {
    return formatAddress(address);
  }
}
