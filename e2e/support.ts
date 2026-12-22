import { type Locator, type Page, expect } from '@playwright/test';

export const SHELL_ORIGIN = 'http://localhost:3000';
export const ORDERS_ORIGIN = 'http://localhost:3001';
export const PRODUCTS_ORIGIN = 'http://localhost:3002';

export const ORDERS_MANIFEST_URL = `${ORDERS_ORIGIN}/mf-manifest.json`;
export const PRODUCTS_MANIFEST_URL = `${PRODUCTS_ORIGIN}/mf-manifest.json`;

export const MISSING_MANIFEST_URL = `${PRODUCTS_ORIGIN}/missing-test-manifest.json`;

export type PanelRemote = 'orders' | 'products' | 'products-simulated-failure';

export function recordRequests(page: Page) {
  const urls: string[] = [];
  page.on('request', (request) => {
    urls.push(request.url());
  });

  return {
    to(prefix: string): string[] {
      return urls.filter((url) => url.startsWith(prefix));
    },
    mark(): number {
      return urls.length;
    },
    since(mark: number, prefix = ''): string[] {
      return urls.slice(mark).filter((url) => url.startsWith(prefix));
    },
  };
}

export function countDocumentLoads(page: Page) {
  let loads = 0;
  page.on('load', () => {
    loads += 1;
  });
  return () => loads;
}

// A remount recreates the element and drops this attribute; an update keeps it.
export async function markMounted(locator: Locator, mark = 'mounted'): Promise<void> {
  await locator.evaluate((element, value) => element.setAttribute('data-e2e', value), mark);
}

export async function expectStillMounted(locator: Locator, mark = 'mounted'): Promise<void> {
  await expect(locator).toHaveAttribute('data-e2e', mark);
}

export function screen(page: Page) {
  const ordersArea = page.locator('main [data-area="orders"]');
  const productsArea = page.locator('main [data-area="products"]');
  const newOrder = page.getByRole('form', { name: 'New order' });
  const controls = page.getByRole('region', { name: 'Demo controls' });
  const panel = page.getByRole('region', { name: 'Technical panel' });

  return {
    header: page.getByRole('banner'),
    openProducts: page.getByRole('button', { name: 'Open products' }),
    closeProducts: page.getByRole('button', { name: 'Close products' }),
    architecture: page.getByRole('button', { name: 'View architecture' }),
    resetDemo: page.getByRole('button', { name: 'Reset demo' }),
    controls,
    simulateFailure: controls.getByRole('button', { name: 'Simulate Products failure' }),
    restoreProducts: controls.getByRole('button', { name: 'Restore Products' }),
    panel,
    panelRow: (remote: PanelRemote) => panel.locator(`[data-remote="${remote}"]`),
    panelCell: (remote: PanelRemote, column: string) =>
      panel.locator(`[data-remote="${remote}"] [data-label="${column}"]`),

    ordersArea,
    ordersModule: ordersArea.getByRole('region', { name: 'Orders', exact: true }),
    ordersFailure: ordersArea.getByRole('alert'),
    ordersVariant: ordersArea.getByText(/^Orders v[12] queue/),
    order: (number: number) =>
      ordersArea.getByRole('article', { name: `Order ${number}`, exact: true }),
    orders: ordersArea.getByRole('article'),
    advance: (number: number, action: 'Start preparing' | 'Mark as ready' | 'Mark as delivered') =>
      ordersArea.getByRole('button', { name: `${action}, order ${number}`, exact: true }),
    newOrder,
    addOption: (product: string) =>
      newOrder.getByRole('button', { name: new RegExp(`^Add ${product}`) }),
    draftItems: newOrder.getByRole('group', { name: 'New order items' }),
    draftTotal: newOrder.getByRole('status', { name: 'New order total' }),
    confirmOrder: newOrder.getByRole('button', { name: 'Confirm order' }),

    productsArea,
    productsModule: productsArea.getByRole('region', { name: 'Products', exact: true }),
    productRow: (product: string) =>
      productsArea.getByRole('listitem').filter({
        has: page.getByRole('heading', { name: product, exact: true }),
      }),
    priceInput: (product: string) => productsArea.getByLabel(`Price of ${product}`),
    savePrice: (product: string) =>
      productsArea.getByRole('button', { name: `Save price of ${product}` }),
    pause: (product: string) => productsArea.getByRole('button', { name: `Pause ${product}` }),
    resume: (product: string) => productsArea.getByRole('button', { name: `Resume ${product}` }),
    productsFailure: productsArea.getByRole('alert'),
    retry: productsArea.getByRole('button', { name: 'Try again' }),
  };
}

export type Screen = ReturnType<typeof screen>;

export async function openShell(page: Page): Promise<Screen> {
  const ui = screen(page);
  await page.goto('/');
  await expect(ui.ordersModule).toBeVisible();
  return ui;
}

export async function changePrice(ui: Screen, product: string, price: string): Promise<void> {
  await ui.priceInput(product).fill(price);
  await ui.savePrice(product).click();
}

export function orderTotal(ui: Screen, number: number): Locator {
  return ui.order(number).locator('strong');
}
