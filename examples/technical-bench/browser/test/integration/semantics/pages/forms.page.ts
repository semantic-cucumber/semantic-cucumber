import { UI } from '@semantic-cucumber/cucumber';

/** Radio groups as fronts build them: an ARIA widget, hidden radios clicked through their labels or the stars beside them, bare native radios, groups a radio or a fieldset disables. */
export const RadiosPage = UI.page({
  route: '/forms/radios',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'Radio groups of every make',
  elements: {
    size: UI.components.radioGroup('Size'),
    // Bootstrap's btn-check: the radio is clipped out of reach, its label beside it takes the click.
    speed: UI.components.radioGroup('Speed'),
    // Stars the page draws beside radios it hides, tied to them by its script alone.
    rating: UI.components.radioGroup('Rating', { chooseWith: (value) => UI.by.css(`#rating .star[data-value="${value}"]`) }),
    mood: UI.components.radioGroup('Mood'),
    // A fieldset without a role is a group, which the name alone does not find.
    colour: UI.components.radioGroup(UI.by.role('group', 'Colour')),
    plan: UI.components.radioGroup('Plan'),
    region: UI.components.radioGroup('Region'),
  },
});

/** Native lists, of several choices and of one. */
export const ListsPage = UI.page({
  route: '/forms/lists',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'Lists to choose from',
  elements: {
    toppings: UI.components.dropdown('Toppings', { multiple: true }),
    delivery: UI.components.dropdown('Delivery'),
  },
});

/** Buttons, a link and fields disabled, or not, by each rule HTML and ARIA give. */
export const StatesPage = UI.page({
  route: '/forms/states',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'Controls enabled and disabled',
  elements: {
    send: UI.components.button('Send'),
    publish: UI.components.button('Publish'),
    reset: UI.components.button('Reset'),
    // A link has no reading of its state: a button's reading of the same element gives it.
    exportLink: UI.components.button(UI.by.role('link', 'Export')),
    archive: UI.components.button('Archive'),
    help: UI.components.button('Help'),
    apply: UI.components.button('Apply'),
    // A part of a label could find another field: whole, it designates this one surely, and the alert of a field never enabled can hold it.
    code: UI.components.textbox(UI.by.label('Code', { exact: true })),
    rename: UI.components.button('Rename'),
    duplicate: UI.components.button('Duplicate'),
    share: UI.components.button('Share'),
  },
});

/** A sign-in form whose password can be shown in clear. */
export const SignInPage = UI.page({
  route: '/forms/sign-in',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'Signing in with a password',
  elements: {
    user: UI.components.textbox('User name'),
    password: UI.components.textbox(UI.by.label('Password', { exact: true })),
    showPassword: UI.components.button('Show password'),
    signIn: UI.components.button('Sign in'),
    greeting: UI.components.element(UI.by.testId('greeting'), { description: 'Who the page welcomes' }),
  },
});

/** Checkboxes and switches, native, ARIA, and native boxes hidden behind a label or a track. */
export const BoxesPage = UI.page({
  route: '/forms/boxes',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'Boxes to tick',
  elements: {
    newsletter: UI.components.checkbox('Newsletter'),
    rememberMe: UI.components.checkbox('Remember me'),
    darkMode: UI.components.checkbox('Dark mode'),
    sound: UI.components.checkbox('Sound'),
    // A switch whose box is hidden behind its styled label.
    terms: UI.components.checkbox('Accept the terms'),
    // Switches whose box is hidden, toggled by a track the page's script ties to it.
    alerts: UI.components.checkbox('Alerts', { toggleWith: UI.by.css('#alerts-track') }),
    digest: UI.components.checkbox('Digest', { toggleWith: UI.by.css('#digest-track') }),
  },
});

/** Fields whose name and error the page links by ARIA, and one the browser's own validation refuses. */
export const FieldsPage = UI.page({
  route: '/forms/fields',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'Fields refused',
  elements: {
    city: UI.components.textbox('City'),
    reference: UI.components.textbox('Reference'),
    pin: UI.components.textbox('Pin'),
    validate: UI.components.button('Validate'),
    next: UI.components.button('Next'),
  },
});

/** One button name on every row of a list, only the last row's button enabled. */
export const RemovalsPage = UI.page({
  route: '/forms/removals',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'Rows to remove',
  elements: {
    rows: UI.components.list(UI.by.css('main tbody tr'), { description: 'The rows' }),
    remove: UI.components.button('Remove'),
  },
});

/** A list whose rows have the shape of the gallery of the board, on a page of its own. */
export const WishlistPage = UI.page({
  route: '/forms/wishlist',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'Products kept for later',
  elements: {
    products: UI.components.list(UI.by.css('main li'), { description: 'The products kept' }),
    remove: UI.components.button('Remove'),
  },
});

/** Orders whose rows each show the command their state allows, the list declaring both by their test ids. */
export const OrdersPage = UI.page({
  route: '/forms/orders',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'Orders to cancel or follow',
  elements: {
    orders: UI.components.list(UI.by.css('article.order'), {
      fields: { number: 'p' },
      actions: { cancel: UI.by.testId('cancel-order'), follow: UI.by.testId('follow-order') },
      description: 'The orders',
    }),
  },
});
