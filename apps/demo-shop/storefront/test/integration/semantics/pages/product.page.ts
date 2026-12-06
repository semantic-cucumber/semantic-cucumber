import { UI } from '@semantic-cucumber/cucumber';

export const ProductPage = UI.page({
  route: '/products/:sku',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'A product',
  elements: {
    product: UI.components.section(UI.by.testId('product'), { fields: { name: '.name', price: '.price' }, description: 'The product sheet' }),
    photo: UI.components.element(UI.by.css('[data-testid="product"] .visual'), (visual: Element) => ({
      photo: visual.querySelector('img.product-photo:not([hidden])')?.getAttribute('src') ?? '',
    }), { description: 'The photo of the product' }),
    thumbnails: UI.components.list(UI.by.css('.gallery .thumb-photo'), {
      data: (thumbnail: Element) => ({ photo: thumbnail.querySelector('img')?.getAttribute('src') ?? '', shown: thumbnail.getAttribute('aria-pressed') === 'true' }),
      description: 'The thumbnails of the gallery',
    }),
    description: UI.components.element(UI.by.testId('description'), { description: 'What the product is' }),
    deliveryPromise: UI.components.element(UI.by.testId('delivery-promise'), { description: 'When an order would be delivered' }),
    related: UI.components.list(UI.by.testId('related-product'), { fields: { name: '.name', price: '.price' }, description: 'What the page suggests beside it' }),
    stockState: UI.components.element(UI.by.testId('stock-state'), { description: 'Whether the product is in stock' }),
    alertSet: UI.components.element(UI.by.testId('alert-set'), { fields: { email: '.email' }, description: 'The back-in-stock alert set' }),
    alertForm: UI.components.element(UI.by.css('[data-testid="back-in-stock"] form'), { fields: { heading: 'h3' }, description: 'The back-in-stock alert to set' }),
    alertEmail: UI.components.textbox('E-mail', { description: 'The address the alert goes to, and why it was refused' }),
    reviewSummary: UI.components.element(UI.by.testId('review-summary'), { fields: { average: '.value', count: '.count' }, description: 'The average rating' }),
    ratingShares: UI.components.list(UI.by.testId('rating-share'), { fields: { stars: '.stars-label', count: '.share-count' }, description: 'How many gave each rating' }),
    reviews: UI.components.list(UI.by.testId('review'), {
      data: (review: Element) => ({
        author: review.querySelector('.author')?.textContent?.trim() ?? '',
        rating: review.querySelector('.stars')?.getAttribute('aria-label') ?? '',
        comment: review.querySelector('.comment')?.textContent?.trim() ?? '',
      }),
      description: 'The reviews, latest first',
    }),
    noReviews: UI.components.element(UI.by.testId('no-reviews'), { description: 'Nobody has rated the product yet' }),
    signInToReview: UI.components.element(UI.by.testId('sign-in-to-review'), { description: 'Signing in comes before rating' }),
    rating: UI.components.radioGroup('Your rating', { description: 'The stars the product is rated with' }),
    comment: UI.components.textbox('Your comment (optional)', { description: 'The comment being written' }),
    // Present only while the price details are hovered.
    priceTooltip: UI.components.tooltip(UI.by.role('tooltip'), { description: 'What the price includes' }),
    priceDetails: UI.components.button('Price details'),
    addToCart: UI.components.button('Add to cart', { description: 'Whether the product can be added' }),
    notifyMe: UI.components.button('Notify me'),
    cancelAlert: UI.components.button('Cancel the alert'),
    postReview: UI.components.button('Post my review', { description: 'Whether the review can be posted' }),
    categoryDeals: UI.components.checkbox('Also tell me about deals in this category', { description: 'Whether the alert also covers the deals of the category' }),
  },
});
