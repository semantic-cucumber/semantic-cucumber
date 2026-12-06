import { UseCases } from '@semantic-cucumber/cucumber';

export type ProductView = { sku: string; name: string; category: string; price: number; status: string; image?: string; images?: string[]; description?: string };
export type ReviewsView = { ratings: Record<'1' | '2' | '3' | '4' | '5', number>; reviews: { author: string; rating: number; comment: string; postedAt: string }[] };

export const browseCategory = UseCases.create({
  description: 'Browse a category',
  http: {
    route: { method: 'GET', path: '/categories/:category/products' },
    access: 'public',
    exec: (http, { category }: { category: string }) => http.call<ProductView[]>({ params: { category } }),
  },
});

export const readProduct = UseCases.create({
  description: 'Read a product',
  http: {
    route: { method: 'GET', path: '/products/:sku' },
    access: 'public',
    exec: (http, { sku }: { sku: string }) => http.call<ProductView>({ params: { sku } }),
  },
});

export const readReviews = UseCases.create({
  description: 'Read the reviews of a product',
  http: {
    route: { method: 'GET', path: '/products/:sku/reviews' },
    access: 'public',
    exec: (http, { sku }: { sku: string }) => http.call<ReviewsView>({ params: { sku } }),
  },
});

export const reviewProduct = UseCases.create({
  description: 'Review a product',
  http: {
    route: { method: 'POST', path: '/products/:sku/reviews' },
    access: 'restricted',
    exec: (http, { sku, rating, comment }: { sku: string; rating: number; comment: string }) => http.call({ params: { sku }, body: { rating, comment } }),
  },
});

export const createProduct = UseCases.create({
  description: 'Create a product',
  http: {
    route: { method: 'POST', path: '/products' },
    access: 'restricted',
    exec: (http, { product }: { product: { sku: string; name: string; category: string; price: number } }) => http.call({ body: product }),
  },
});

export const putOnSale = UseCases.create({
  description: 'Put a product on sale',
  http: {
    route: { method: 'POST', path: '/products/:sku/publish' },
    access: 'restricted',
    exec: (http, { sku }: { sku: string }) => http.call({ params: { sku } }),
  },
});

export const changePrice = UseCases.create({
  description: 'Change the price of a product',
  http: {
    route: { method: 'PUT', path: '/products/:sku/price' },
    access: 'restricted',
    exec: (http, { sku, price }: { sku: string; price: number }) => http.call({ params: { sku }, body: { price } }),
  },
});

export const withdrawProduct = UseCases.create({
  description: 'Withdraw a product from sale',
  http: {
    route: { method: 'POST', path: '/products/:sku/withdraw' },
    access: 'restricted',
    exec: (http, { sku }: { sku: string }) => http.call({ params: { sku } }),
  },
});
