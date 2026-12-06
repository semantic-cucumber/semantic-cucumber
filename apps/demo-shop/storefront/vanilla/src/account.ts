import { h } from './core';
import { openDialog } from './dialog';
import { navigate } from './router';
import { session } from './session';
import { toaster } from './toaster';
import { addAddress, closeAccount, formatAddress, makeDefaultAddress, myProfile, withDefault, type Address } from '../../common/src/customers-api';

export function account(main: HTMLElement): void {
  let addresses: readonly Address[] = [];
  const profileArea = h('div', {});
  const list = h('ul', { class: 'rows' });

  const paintAddresses = (): void => {
    list.replaceChildren(
      ...addresses.map((address) =>
        h('li', { 'data-testid': 'address-row' },
          h('span', { class: 'line name' }, formatAddress(address)),
          h('span', { class: 'preference' }, address.preference === 'DEFAULT' ? 'Default' : 'Other'),
          ...(address.preference === 'DEFAULT'
            ? []
            : [h('button', { type: 'button', class: 'secondary', 'aria-label': `Make ${formatAddress(address)} the default`, onClick: () => void makeDefault(address) }, 'Make default')]),
        ),
      ),
    );
  };

  const makeDefault = async (address: Address): Promise<void> => {
    const result = await makeDefaultAddress(session.token(), address.id);
    if (!result.ok) {
      toaster.error('The default address could not be changed');
      return;
    }
    addresses = withDefault(addresses, address.id);
    paintAddresses();
    toaster.success('Default address changed');
  };

  const askForAddress = (): void => {
    const field = (id: string, label: string) => [h('label', { for: id }, label), h('input', { id }) as HTMLInputElement] as const;
    const [lineLabel, line] = field('address-line', 'Street');
    const [postalCodeLabel, postalCode] = field('address-postal-code', 'Postal code');
    const [cityLabel, city] = field('address-city', 'City');
    const form = h('form', { class: 'stacked' }, lineLabel, line, postalCodeLabel, postalCode, cityLabel, city,
      h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'primary' }, 'Save'), h('button', { type: 'button', class: 'secondary', onClick: () => close() }, 'Cancel')),
    );
    const close = openDialog('New address', 'address-title', [form], () => {});
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const typed = { line: line.value, postalCode: postalCode.value, city: city.value };
      const result = await addAddress(session.token(), typed);
      if (!result.ok) {
        toaster.error('The address could not be added');
        return;
      }
      addresses = [...addresses, { ...typed, id: result.body.id, preference: result.body.preference }];
      paintAddresses();
      close();
      toaster.success('Address added');
    });
  };

  const askToClose = (): void => {
    const close = openDialog('Close your account?', 'close-title', [
      h('p', {}, 'Your addresses are deleted and you are signed out.'),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'primary', onClick: () => { close(); void closeIt(); } }, 'Yes, close it'),
        h('button', { type: 'button', class: 'secondary', onClick: () => close() }, 'Keep it'),
      ),
    ], () => {});
  };

  const closeIt = async (): Promise<void> => {
    const result = await closeAccount(session.token());
    if (!result.ok) {
      toaster.error('The account could not be closed');
      return;
    }
    session.end();
    toaster.info('Your account is closed');
    navigate('/');
  };

  const signOut = (): void => {
    session.end();
    toaster.info('Signed out');
    navigate('/');
  };

  main.replaceChildren(
    h('section', { class: 'card', 'data-testid': 'account' },
      h('h2', {}, 'Your account'),
      h('p', { 'data-testid': 'signed-in' }, 'Signed in as ', h('span', { class: 'email' }, session.signedIn.get()?.email ?? '')),
      profileArea,
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'secondary', onClick: askForAddress }, 'Add an address'),
        h('button', { type: 'button', class: 'secondary', onClick: signOut }, 'Sign out'),
        h('button', { type: 'button', class: 'secondary', onClick: askToClose }, 'Close my account'),
      ),
    ),
  );

  void myProfile(session.token()).then((result) => {
    if (!result.ok) {
      profileArea.replaceChildren(h('p', { role: 'alert', class: 'error', 'data-testid': 'profile-error' }, 'Your profile could not be loaded.'));
      return;
    }
    addresses = result.body.addresses;
    profileArea.replaceChildren(h('p', { 'data-testid': 'profile' }, 'Name: ', h('span', { class: 'name' }, result.body.name)), h('h3', {}, 'Addresses'), list);
    paintAddresses();
  });
}
