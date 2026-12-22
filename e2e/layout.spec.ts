import { type Page, expect, test } from '@playwright/test';
import { openShell } from './support';

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('layout and keyboard', () => {
  test('desktop puts Products beside Orders; on a phone the panels stack', async ({
    page,
    isMobile,
  }) => {
    const ui = await openShell(page);
    await ui.architecture.click();
    await ui.openProducts.click();
    await expect(ui.productsModule).toBeVisible();
    await ui.addOption('House Burger').click();

    const orders = await ui.ordersArea.boundingBox();
    const products = await ui.productsArea.boundingBox();
    const queue = await ui.order(1042).boundingBox();
    const form = await ui.newOrder.boundingBox();
    if (!orders || !products || !queue || !form) throw new Error('An area has no bounding box.');

    if (isMobile) {
      expect(form.y).toBeGreaterThanOrEqual(queue.y + queue.height);
      expect(products.y).toBeGreaterThanOrEqual(orders.y + orders.height);
      expect(Math.abs(products.x - orders.x)).toBeLessThan(2);
    } else {
      expect(form.x).toBeGreaterThanOrEqual(queue.x + queue.width);
      expect(products.x).toBeGreaterThanOrEqual(orders.x + orders.width);
      expect(Math.abs(products.y - orders.y)).toBeLessThan(2);
    }
    await expectNoHorizontalOverflow(page);

    // With the technical panel open, both modules can still be used.
    await ui.advance(1044, 'Start preparing').click();
    await expect(ui.order(1044)).toContainText('Preparing');
    await ui.pause('Flan').click();
    await expect(ui.addOption('Flan')).toHaveCount(0);

    await ui.simulateFailure.click();
    await expect(ui.productsFailure).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test('View architecture identifies the shell, Orders and Products with an outline and a label', async ({
    page,
  }) => {
    const ui = await openShell(page);
    await ui.openProducts.click();
    await expect(ui.productsModule).toBeVisible();

    await expect(ui.panel).toHaveCount(0);
    await ui.architecture.click();
    await expect(ui.architecture).toHaveAttribute('aria-pressed', 'true');

    await expect(page.getByText('Shell host at localhost:3000')).toBeVisible();
    await expect(ui.ordersArea.getByText('Orders remote at localhost:3001/')).toBeVisible();
    await expect(ui.productsArea.getByText('Products remote at localhost:3002/')).toBeVisible();
    for (const area of [ui.ordersArea, ui.productsArea]) {
      const outline = await area.evaluate((element) => getComputedStyle(element).outlineStyle);
      expect(outline).toBe('solid');
    }

    const summary = ui.panel.locator('summary').first();
    await expect(ui.panel.getByRole('table')).toBeVisible();
    await expect(ui.panel).toContainText('mesa42_shell');
    await ui.panel.getByText('Technical panel', { exact: true }).click();
    await expect(ui.panel.getByRole('table')).toBeHidden();
    await expect(summary).toContainText(/Orders\s*loaded/);
    await expect(summary).toContainText(/Products\s*loaded/);
    await ui.panel.getByText('Technical panel', { exact: true }).click();
    await expect(ui.panel.getByRole('table')).toBeVisible();

    await ui.architecture.click();
    await expect(ui.panel).toHaveCount(0);
    await expect(page.getByText('Shell host at localhost:3000')).toHaveCount(0);
    await expect(ui.ordersModule).toBeVisible();
    await expect(ui.productsModule).toBeVisible();
  });

  test('the whole demo can be driven from the keyboard, with visible focus', async ({ page }) => {
    const ui = await openShell(page);

    await page.keyboard.press('Tab');
    await expect(ui.openProducts).toBeFocused();
    const focusRing = await ui.openProducts.evaluate((element) => {
      const style = getComputedStyle(element);
      return { style: style.outlineStyle, width: Number.parseFloat(style.outlineWidth) };
    });
    expect(focusRing.style).toBe('solid');
    expect(focusRing.width).toBeGreaterThanOrEqual(2);

    await page.keyboard.press('Enter');
    await expect(ui.productsModule).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(ui.architecture).toBeFocused();
    await page.keyboard.press('Space');
    await expect(ui.panel).toBeVisible();

    await ui.addOption('House Burger').focus();
    await page.keyboard.press('Enter');
    await expect(ui.draftTotal).toHaveText('$32.00');
    await ui.priceInput('House Burger').focus();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('35.00');
    await page.keyboard.press('Enter');
    await expect(ui.draftTotal).toHaveText('$35.00');
    await ui.confirmOrder.focus();
    await page.keyboard.press('Enter');
    await expect(ui.order(1046)).toBeVisible();
  });
});
