import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../../../../src/report/pages/run-report/document/render-report';
import { openPage, type OpenPage } from '../../../../screen-guards/page-reading';

// The Elements of a front, as the reader uses them: its families, its search, its cards, its stacks of labels.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const storefront = JSON.parse(fs.readFileSync(path.join(here, '../../../..', 'screen-guards', 'models', 'demo-shop-storefront.model.json'), 'utf8')) as ReportModel;

let opened: OpenPage | undefined;
afterEach(async () => {
  await opened?.close();
  opened = undefined;
});

async function elementsOf(model: ReportModel, address = ''): Promise<OpenPage> {
  opened = await openPage(renderFromModel(model, { locale: 'en' }), address ? `http://localhost/#${address}` : undefined);
  await click(opened, opened.document.querySelector<HTMLElement>('.tab[data-panel="p-front-el"]')!);
  return opened;
}

const click = async (page: OpenPage, target: HTMLElement) => {
  target.click();
  await page.settle();
};
const all = (document: Document, selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector));
const cardNames = (document: Document) => all(document, '#feBody .fe-card .fe-name').map((name) => name.textContent);
const familyButton = (document: Document, family: string) => document.querySelector<HTMLElement>(`#feFamilies button[data-family="${family}"]`)!;
const type = async (page: OpenPage, text: string) => {
  const field = page.document.getElementById('feText') as HTMLInputElement;
  field.value = text;
  field.dispatchEvent(new (page.document.defaultView as unknown as typeof globalThis).Event('input'));
  await page.settle();
};
const declaredOf = (model: ReportModel) => (model.pages ?? []).flatMap((page) => [...(page.regions ?? []), ...(page.targets ?? [])]);

describe('the Elements of a front', () => {
  it('is drawn the first time its tab opens, on the elements displayed', async () => {
    opened = await openPage(renderFromModel(storefront, { locale: 'en' }));
    const before = [opened.document.getElementById('feHead')?.textContent, opened.document.getElementById('feBody')?.children.length];

    await click(opened, opened.document.querySelector<HTMLElement>('.tab[data-panel="p-front-el"]')!);

    expect(before).toEqual(['', 0]);
    expect(opened.document.querySelector('#feHead h2')?.textContent).toBe('Elements');
    expect(all(opened.document, '#feFamilies button').map((button) => [button.firstChild?.textContent, button.classList.contains('on')])).toEqual([
      ['Display', true],
      ['Interaction', false],
      ['Undeclared', false],
    ]);
    expect(cardNames(opened.document).length).toBeGreaterThan(0);
  });

  it('shows one family at a time, and names it in the address', async () => {
    const page = await elementsOf(storefront);
    const displayed = cardNames(page.document);

    await click(page, familyButton(page.document, 'touch'));

    expect(familyButton(page.document, 'touch').classList.contains('on')).toBe(true);
    expect(cardNames(page.document)).not.toEqual(displayed);
    expect(decodeURIComponent(page.document.location.hash)).toContain('family=touch');
  });

  it('counts each family on its button: the declared elements displayed and acted on make all those declared', async () => {
    const page = await elementsOf(storefront);
    const countOf = (family: string) => Number(familyButton(page.document, family).querySelector('.n')?.textContent);

    expect(countOf('read') + countOf('touch')).toBe(declaredOf(storefront).length);
  });

  it('searches as the reader types, says what it keeps of all, says when nothing is found, and clears on Escape', async () => {
    const page = await elementsOf(storefront);
    const all_ = cardNames(page.document);
    const first = all_[0]!;

    await type(page, first);
    const kept = cardNames(page.document);
    const count = page.document.getElementById('feTextCount')?.textContent;
    await type(page, 'zzzz-nothing');
    const nothing = page.document.querySelector('#feBody .fs-empty')?.textContent;
    const field = page.document.getElementById('feText') as HTMLInputElement;
    field.dispatchEvent(new (page.document.defaultView as unknown as typeof globalThis).KeyboardEvent('keydown', { key: 'Escape' }));
    await page.settle();

    expect(kept).toContain(first);
    expect(count).toMatch(/^\d+ of \d+$/);
    expect(nothing).toBe('No element holds “zzzz-nothing”.');
    expect([field.value, cardNames(page.document), page.document.getElementById('feTextCount')?.textContent]).toEqual(['', all_, '']);
  });

  it('opens a declared element in its sheet, among the elements of its type', async () => {
    const page = await elementsOf(storefront);
    const card = all(page.document, '#feBody .fe-card')[0]!;
    const name = card.querySelector('.fe-name')?.textContent;
    const ofItsType = all(page.document, '#feBody .fp-section')[0]!.querySelectorAll('.fe-card').length;

    await click(page, card);

    expect((page.document.getElementById('feDlg') as HTMLDialogElement).open).toBe(true);
    expect(page.document.getElementById('feTitle')?.textContent).toContain(name);
    expect(page.document.getElementById('feCount')?.textContent).toBe(`1 / ${ofItsType}`);
  });

  it('unfolds a stack of undeclared labels on a click, its labels in its place, the first naming the stack', async () => {
    // Two labels seen at one place of the cart, as a button whose name holds data shows them.
    const model = structuredClone(storefront) as unknown as { actionCoverage: { pages: { route: string; actions: object[] }[] } };
    const label = (name: string) => ({ role: 'button', name, copies: 1, structure: 'main>section.coupons>button#0', touched: false, scenarios: [], useCases: [], declared: false });
    model.actionCoverage.pages.find((each) => each.route === '/cart')!.actions.push(label('Coupon SPRING'), label('Coupon WINTER'));
    const page = await elementsOf(model as unknown as ReportModel);
    await click(page, familyButton(page.document, 'undeclared'));
    const stack = page.document.querySelector<HTMLElement>('#feBody .fe-card.fp-stack')!;
    const folded = all(page.document, '#feBody .fe-card').length;

    await click(page, stack);
    const band = all(page.document, '#feBody .fe-card[data-band]');

    expect(band.length).toBeGreaterThan(1);
    expect(all(page.document, '#feBody .fe-card').length).toBe(folded - 1 + band.length);
    expect(band.map((card) => card.hasAttribute('data-band-label'))).toEqual([true, ...Array(band.length - 1).fill(false)]);
  });

  it('opens on the family its address names', async () => {
    const page = await elementsOf(storefront, 'tab=elements&family=undeclared');

    expect(familyButton(page.document, 'undeclared').classList.contains('on')).toBe(true);
  });

  it('tells its screen to the guard, on its head, its count, its families and its body', async () => {
    const { document } = await elementsOf(storefront);
    const told = (id: string) => Object.keys((document.getElementById(id) as HTMLElement & { shownView?: object }).shownView ?? {});

    expect(['feHead', 'feTextCount', 'feFamilies', 'feBody'].map(told)).toEqual(Array(4).fill(['title', 'lede', 'searchCount', 'families', 'body']));
  });
});
