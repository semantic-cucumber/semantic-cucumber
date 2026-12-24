import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { deliveryOfferClosed, deliveryOfferClosedCookie } from '../../../common/src/delivery-offer';
import { AccountMenuComponent } from './account-menu.component';
import { Session } from './session.service';
import { ToasterComponent } from './toaster.component';

/** The chrome: the tabs are routes and follow the session; the toaster is global. */
@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-root',
  standalone: true,
  imports: [AccountMenuComponent, RouterOutlet, RouterLink, RouterLinkActive, ToasterComponent],
  template: `
    @if (deliveryOfferShown()) {
      <div class="promo">
        Free delivery from <strong>€50</strong> · Free returns within 30 days
        <button type="button" class="promo-close" aria-label="Close the delivery offer" (click)="closeDeliveryOffer()">×</button>
      </div>
    }
    <header>
      <a class="brand" routerLink="/"><img src="/assets/logo.svg" alt="" width="28" height="28" />demo-shop</a>
      <button type="button" class="menu-toggle" aria-controls="main-nav" [attr.aria-expanded]="menuOpen()" (click)="menuOpen.set(!menuOpen())">Menu</button>
      <nav id="main-nav" [class.open]="menuOpen()">
        <a routerLink="/products" routerLinkActive="active">Catalog</a>
        @if (session.signedIn()) {
          <a routerLink="/cart" routerLinkActive="active">Cart</a>
          <a routerLink="/orders" routerLinkActive="active">Orders</a>
          @if (session.isMerchandiser()) {
            <a routerLink="/admin" routerLinkActive="active">Catalog management</a>
          }
        } @else {
          <a routerLink="/login" routerLinkActive="active">Sign in</a>
        }
      </nav>
      @if (session.signedIn(); as signedIn) {
        <div class="account-menu" [signedIn]="signedIn"></div>
      }
    </header>
    <main><router-outlet /></main>
    <footer class="site-footer">
      <div class="inner">
        <span><strong>demo-shop</strong> — desk essentials, delivered.</span>
        <span>A demonstration shop for semantic-cucumber.</span>
      </div>
    </footer>
    <app-toaster />
  `,
})
export class AppComponent {
  readonly session = inject(Session);
  readonly deliveryOfferShown = signal(!deliveryOfferClosed(document.cookie));
  readonly menuOpen = signal(false);

  constructor() {
    inject(Router).events.subscribe((event) => {
      if (!(event instanceof NavigationEnd)) return;
      this.session.refresh();
      this.menuOpen.set(false);
    });
  }

  closeDeliveryOffer(): void {
    document.cookie = deliveryOfferClosedCookie();
    this.deliveryOfferShown.set(false);
  }
}
