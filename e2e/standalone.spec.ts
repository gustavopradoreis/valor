import { expect, test } from '@playwright/test';
import {
  ORDERS_ORIGIN,
  PRODUCTS_ORIGIN,
  SHELL_ORIGIN,
  changePrice,
  openShell,
  orderTotal,
  recordRequests,
  screen,
} from './support';

test.describe('remotes in standalone mode', () => {
  test('the root of port 3001 opens Orders on its own, without the shell and without Products', async ({
    page,
  }) => {
    const requests = recordRequests(page);
    await page.goto(`${ORDERS_ORIGIN}/`);
    const ui = screen(page);

    await expect(page).toHaveTitle('Orders · Mesa 42');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Orders v1 in standalone mode',
    );
    const module = page.getByRole('region', { name: 'Orders', exact: true });
    await expect(module).toContainText('Orders v1 queue as a list');
    await expect(module.getByRole('list', { name: 'Orders by arrival time' })).toBeVisible();

    const orders = module.getByRole('article');
    await expect(orders).toHaveCount(5);
    const order1042 = module.getByRole('article', { name: 'Order 1042' });
    await expect(order1042.locator('strong')).toHaveText('$78.50');

    await ui.addOption('House Burger').click();
    await ui.addOption('Fries').click();
    await expect(ui.draftTotal).toHaveText('$46.50');
    await ui.confirmOrder.click();
    await expect(orders).toHaveCount(6);
    const created = module.getByRole('article', { name: 'Order 1046' });
    await expect(created.locator('strong')).toHaveText('$46.50');
    await created.getByRole('button', { name: 'Start preparing, order 1046' }).click();
    await expect(created).toContainText('Preparing');

    expect(requests.to(SHELL_ORIGIN)).toEqual([]);
    expect(requests.to(PRODUCTS_ORIGIN)).toEqual([]);
    expect(requests.to(`${ORDERS_ORIGIN}/static/js/`).length).toBeGreaterThan(0);

    // Standalone state lives in memory: nothing is stored and a reload starts over.
    expect(await page.evaluate(() => window.localStorage.length)).toBe(0);
    await page.reload();
    await expect(orders).toHaveCount(5);
  });

  test('port 3002 opens Products on its own, without the shell and without Orders', async ({
    page,
  }) => {
    const requests = recordRequests(page);
    await page.goto(`${PRODUCTS_ORIGIN}/`);

    await expect(page).toHaveTitle('Products · Mesa 42');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Products in standalone mode');
    const module = page.getByRole('region', { name: 'Products', exact: true });
    await expect(module.getByRole('heading', { level: 3 })).toHaveText([
      'House Burger',
      'Fries',
      'Crispy Chicken',
      'Garden Salad',
      'Lemonade',
      'Flan',
    ]);
    await expect(page.getByLabel('Price of House Burger')).toHaveValue('32.00');
    await expect(page.getByLabel('Price of Fries')).toHaveValue('14.50');

    await page.getByLabel('Price of House Burger').fill('35');
    await page.getByRole('button', { name: 'Save price of House Burger' }).click();
    await expect(page.getByLabel('Price of House Burger')).toHaveValue('35.00');
    await page.getByRole('button', { name: 'Pause Fries' }).click();
    await expect(module).toContainText('6 on the menu, 1 paused');
    await expect(page.getByRole('button', { name: 'Resume Fries' })).toBeVisible();

    expect(requests.to(SHELL_ORIGIN)).toEqual([]);
    expect(requests.to(ORDERS_ORIGIN)).toEqual([]);
    expect(await page.evaluate(() => window.localStorage.length)).toBe(0);
  });

  test('the technical panel opens each application in standalone mode in another tab', async ({
    page,
    context,
  }) => {
    const ui = await openShell(page);
    await ui.architecture.click();

    const cases = [
      {
        link: 'Open standalone: Orders',
        url: `${ORDERS_ORIGIN}/`,
        heading: 'Orders v1 in standalone mode',
      },
      {
        link: 'Open standalone: Products',
        url: `${PRODUCTS_ORIGIN}/`,
        heading: 'Products in standalone mode',
      },
    ];

    for (const { link, url, heading } of cases) {
      const anchor = ui.panel.getByRole('link', { name: link });
      await expect(anchor).toHaveAttribute('target', '_blank');
      await expect(anchor).toHaveAttribute('href', url);

      const [tab] = await Promise.all([context.waitForEvent('page'), anchor.click()]);
      await expect(tab.getByRole('heading', { level: 1 })).toHaveText(heading);
      await tab.close();
    }

    // The standalone tabs loaded nothing into the shell.
    await expect(ui.panelRow('products')).toContainText('not requested');
  });

  test('what happens in a standalone remote does not change the shell', async ({
    page,
    context,
  }) => {
    const ui = await openShell(page);
    await ui.openProducts.click();
    await changePrice(ui, 'House Burger', '35.00');

    const standalone = await context.newPage();
    await standalone.goto(`${PRODUCTS_ORIGIN}/`);
    await expect(standalone.getByLabel('Price of House Burger')).toHaveValue('32.00');
    await standalone.getByLabel('Price of House Burger').fill('99.90');
    await standalone.getByRole('button', { name: 'Save price of House Burger' }).click();
    await expect(standalone.getByRole('status')).toContainText('Price updated');
    await standalone.close();

    await page.reload();
    await expect(ui.addOption('House Burger')).toContainText('$35.00');
    await expect(orderTotal(ui, 1042)).toHaveText('$78.50');
  });
});
