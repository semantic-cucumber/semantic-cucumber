import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CATEGORIES, createProduct, productsIn, publish, reprice, withdraw, type ManagedProduct, type ProductStatus } from '../../../../common/src/catalog-api';
import { BOARD_COLUMNS, centsFromEuros, eurosFromCents, moveTowards, statusLabel, withProduct } from '../../../../common/src/catalog-board';
import { formatPrice } from '../../../../common/src/money';
import { Session } from '../session.service';
import { Toaster } from '../toaster.service';

const SKU_TAKEN = 409;

/**
 * catalog lists only what is on sale: the board shows those, and the products created or moved during the visit.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-management',
  standalone: true,
  imports: [FormsModule],
  template: `
    <section class="card" data-testid="catalog-management">
      <h2>Catalog management</h2>
      <div class="toolbar">
        <div class="field">
          <label for="management-category">Category</label>
          <select id="management-category" [ngModel]="category()" (ngModelChange)="choose($event)">
            @for (option of categories; track option.slug) {
              <option [value]="option.slug">{{ option.label }}</option>
            }
          </select>
        </div>
      </div>
      <form class="toolbar board-form" (ngSubmit)="create()">
        <div class="field"><label for="new-sku">SKU</label><input id="new-sku" name="sku" [(ngModel)]="sku" /></div>
        <div class="field"><label for="new-name">Name</label><input id="new-name" name="name" [(ngModel)]="name" /></div>
        <div class="field"><label for="new-price">Price (€)</label><input id="new-price" name="price" [(ngModel)]="price" /></div>
        <button type="submit" class="primary">Create the product</button>
      </form>
      <div class="board">
        @for (column of columns; track column.status) {
          <section class="column" [attr.data-testid]="'drop-' + column.status" (dragover)="$event.preventDefault()" (drop)="drop(column.status)">
            <h3>{{ column.label }}</h3>
            <ul class="managed">
              @for (product of inColumn(column.status); track product.sku) {
                <li data-testid="managed-product">
                  <button type="button" class="grip" draggable="true" [attr.aria-label]="'Move ' + product.name" (dragstart)="dragged = product">⠿</button>
                  <span class="name">{{ product.name }}</span>
                  <span class="state">{{ label(product.status) }}</span>
                  <span class="price">{{ formatted(product.price) }}</span>
                  <label class="on-sale">
                    <input type="checkbox" [attr.aria-label]="'On sale: ' + product.name" [checked]="product.status === 'ON_SALE'" (change)="toggle(product, $any($event.target).checked)" />
                    On sale
                  </label>
                  <input class="price-field" [attr.aria-label]="'Price of ' + product.name" [value]="editable(product.price)" #priceField />
                  <button type="button" class="secondary" [attr.aria-label]="'Save the price of ' + product.name" (click)="changePrice(product, priceField.value)">Save</button>
                </li>
              }
            </ul>
          </section>
        }
      </div>
    </section>
  `,
})
export class ManagementComponent implements OnInit {
  private readonly session = inject(Session);
  private readonly toaster = inject(Toaster);

  readonly categories = CATEGORIES;
  readonly columns = BOARD_COLUMNS;
  readonly category = signal(CATEGORIES[0]!.slug);
  readonly products = signal<readonly ManagedProduct[]>([]);
  dragged: ManagedProduct | null = null;
  sku = '';
  name = '';
  price = '';

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const result = await productsIn(this.category());
    if (!result.ok) {
      this.toaster.error('The catalog could not be loaded');
      return;
    }
    this.products.set(result.body.map((product) => ({ ...product, status: 'ON_SALE' as const })));
  }

  choose(category: string): void {
    this.category.set(category);
    void this.load();
  }

  inColumn(status: ProductStatus): ManagedProduct[] {
    return this.products().filter((product) => product.status === status);
  }

  async create(): Promise<void> {
    const cents = centsFromEuros(this.price);
    if (cents === null) {
      this.toaster.error('The price must be an amount in euros');
      return;
    }
    const result = await createProduct(this.session.token(), { sku: this.sku, name: this.name, category: this.category(), price: cents });
    if (!result.ok) {
      this.toaster.error(result.status === SKU_TAKEN ? 'This SKU is already taken' : 'The product could not be created');
      return;
    }
    this.products.update((current) => withProduct(current, result.body));
    this.toaster.success('Product created');
  }

  async drop(status: ProductStatus): Promise<void> {
    const product = this.dragged;
    this.dragged = null;
    if (product !== null) await this.move(product, status);
  }

  async toggle(product: ManagedProduct, onSale: boolean): Promise<void> {
    await this.move(product, onSale ? 'ON_SALE' : 'WITHDRAWN');
  }

  async changePrice(product: ManagedProduct, typed: string): Promise<void> {
    const cents = centsFromEuros(typed);
    if (cents === null) {
      this.toaster.error('The price must be an amount in euros');
      return;
    }
    const result = await reprice(this.session.token(), product.sku, cents);
    if (!result.ok) {
      this.toaster.error('The price could not be changed');
      return;
    }
    this.products.update((current) => withProduct(current, result.body));
    this.toaster.success(`Price of ${product.name} changed`);
  }

  private async move(product: ManagedProduct, status: ProductStatus): Promise<void> {
    const call = moveTowards(product.status, status);
    if (call === 'none') return;
    if (call === 'refused') {
      this.toaster.error('A product cannot go back to draft');
      return;
    }
    const result = await (call === 'publish' ? publish : withdraw)(this.session.token(), product.sku);
    if (!result.ok) {
      this.toaster.error('The product could not be moved');
      return;
    }
    this.products.update((current) => withProduct(current, result.body));
    this.toaster.success(call === 'publish' ? `${product.name} is on sale` : `${product.name} is withdrawn`);
  }

  label(status: ProductStatus): string {
    return statusLabel(status);
  }

  formatted(cents: number): string {
    return formatPrice(cents);
  }

  editable(cents: number): string {
    return eurosFromCents(cents);
  }
}
