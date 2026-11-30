import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// Turnstile's widget script would call Cloudflare from localhost, which its domain list rejects.
// Tests stub it out; the Worker-side check is exercised separately.
test.beforeEach(async ({ page }) => {
  await page.route('https://challenges.cloudflare.com/**', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }));
});

const PAGES = ['', 'what-we-build/', 'work/', 'work/sarvesh-analytics/', 'approach/', 'about/', 'contact/', 'thanks/'];
const MCP = 'https://www.sarveshanalytics.com/mcp';

// Stand-in for the live Sarvesh endpoint, so tests never depend on another server.
async function mockMcp(page) {
  await page.route(MCP, async (route) => {
    const req = route.request().postDataJSON();
    const name = req.params?.name;
    const payload = name === 'search_site'
      ? [{ title: 'Trace Moisture in Nitrogen', group: 'Application', url: 'https://www.sarveshanalytics.com/applications/x.html', summary: 'Online dew point analyser.' }]
      : { title: 'ACCURRA-S 3030 or 3130, percent oxygen', models: ['3030: electrochemical'], why: ['Both cover percent oxygen.'], sample_handling: ['Built-in filter is enough.'], links: [{ label: 'Models', url: 'https://www.sarveshanalytics.com/oxygen-gas-analyser.html' }], note: 'Indicative.' };
    await route.fulfill({ json: { jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: JSON.stringify(payload) }] } } });
  });
}

for (const p of PAGES) {
  test(`/${p} renders cleanly and passes accessibility checks`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await mockMcp(page);
    const res = await page.goto(p);
    expect(res.status()).toBe(200);
    await expect(page.locator('h1')).toHaveCount(1);
    expect(await page.title()).toMatch(/Daedalus/);
    expect((await page.locator('meta[name=description]').getAttribute('content')).length).toBeLessThanOrEqual(160);
    // Accessibility: WCAG 2.2 A and AA rules.
    const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test(`/${p} fits a phone without sideways scrolling and passes accessibility checks there`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await mockMcp(page);
    await page.goto(p);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    // Accessibility at phone size too, after scrolling through so lazy content is present.
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 30)); } scrollTo(0, 0); });
    const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`)).toEqual([]);
  });
}

test('every internal link resolves', async ({ page, request }) => {
  const seen = new Set();
  for (const p of PAGES) {
    await page.goto(p);
    for (const href of await page.$$eval('a[href]', (as) => as.map((a) => a.getAttribute('href')))) {
      if (href.startsWith('/daedalus/')) seen.add(href.split(/[?#]/)[0]);
    }
  }
  for (const href of seen) {
    const r = await request.get(href.replace('/daedalus/', ''));
    expect(r.status(), href).toBe(200);
  }
  // Every page is reachable from the site's own links (thanks/ is only reached by sending the form).
  for (const p of PAGES.filter((x) => x !== 'thanks/')) expect(seen, `/daedalus/${p}`).toContain(`/daedalus/${p}`);
});

test('unknown pages show the 404 page', async ({ page }) => {
  const r = await page.goto('no-such-page/');
  expect(r.status()).toBe(404);
  await expect(page.getByRole('heading', { name: /leads nowhere/ })).toBeVisible();
});

test('case study: journey stepper, before/after and keyboard', async ({ page }) => {
  await mockMcp(page);
  await page.goto('work/sarvesh-analytics/');
  const rail = page.getByRole('tablist', { name: 'Stages' });
  const tabs = rail.getByRole('tab');
  const current = () => rail.getByRole('tab', { selected: true });
  await expect(current()).toContainText('Found');
  await page.getByRole('button', { name: 'Next →' }).click();
  await expect(current()).toContainText('Specified');
  await current().press('ArrowRight');
  await expect(current()).toContainText('Selected');
  await current().press('End');
  await expect(current()).toContainText('Won again');
  await page.getByRole('button', { name: 'The usual way' }).click();
  await expect(page.locator('.cs-panel[data-active=true] .cs-mess')).toBeVisible();
  await page.getByRole('button', { name: 'With Daedalus' }).click();
  await expect(page.locator('.cs-panel[data-active=true] .cs-mess')).toBeHidden();
  expect(await tabs.count()).toBe(9);
  // Loading the page must not scroll it.
  await page.goto('work/sarvesh-analytics/');
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('case study: live console renders human and agent views', async ({ page }) => {
  await mockMcp(page);
  await page.goto('work/sarvesh-analytics/');
  await page.locator('#live').scrollIntoViewIfNeeded();
  await expect(page.locator('.cs-human')).toContainText('Trace Moisture in Nitrogen');
  await page.getByRole('button', { name: 'Agent view' }).click();
  await expect(page.locator('.cs-agent')).toContainText('"search_site"');
  await page.getByRole('button', { name: 'Human view' }).click();
  await page.getByRole('tab', { name: 'Recommend an analyser' }).click();
  await expect(page.locator('.cs-human h4')).toHaveText('ACCURRA-S 3030 or 3130, percent oxygen');
});

test('case study: live console fails gracefully', async ({ page }) => {
  await page.route(MCP, (route) => route.abort());
  await page.goto('work/sarvesh-analytics/');
  await page.locator('#live').scrollIntoViewIfNeeded();
  await expect(page.locator('.cs-human')).toContainText('did not answer');
});

test('case study: ACCURRA Connect demo raises, acknowledges and calibrates', async ({ page }) => {
  await mockMcp(page);
  await page.goto('work/sarvesh-analytics/');
  await page.locator('.cs-connect').evaluate((el) => { el.dataset.speed = '8'; });
  await page.locator('#connect .cn-demo').scrollIntoViewIfNeeded();
  await expect(page.locator('.cn-card[data-id=co] .v')).not.toHaveText('—');
  await expect(page.locator('.cn-alarm')).toBeHidden();
  await page.getByRole('button', { name: /Push the stack CO past its alarms/ }).click();
  await expect(page.locator('.cn-alarm')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.cn-card[data-id=co] .cn-state')).toHaveText(/Alarm [12]/);
  await page.getByRole('button', { name: 'Acknowledge' }).click();
  await expect(page.locator('.cn-log')).toContainText('acknowledged by the operator');
  await page.getByRole('button', { name: 'Calibrate the furnace O2' }).click();
  await expect(page.locator('.cn-card[data-id=o2] .cn-state')).toHaveText('Calibrating');
  await expect(page.locator('.cn-cal-text')).toContainText('Calibration complete', { timeout: 20_000 });
  await expect(page.locator('.cn-log')).toContainText('zero accepted');
});

test('map it to your company → prefilled contact form', async ({ page }) => {
  await mockMcp(page);
  await page.goto('work/sarvesh-analytics/');
  await page.locator('#yours').scrollIntoViewIfNeeded();
  await page.getByText('Industrial distributor').click();
  await page.getByText('Winning tenders').click();
  await expect(page.locator('.cs-result h3')).toContainText('an industrial distributor');
  await page.locator('.cs-result a.btn').click();
  await expect(page).toHaveURL(/contact\/\?interest=/);
  await expect(page.locator('#f-msg')).toHaveValue(/industrial distributor/);
});

test('contact form sends, and explains errors', async ({ page }) => {
  let posted = null;
  await page.route('**/api/contact', async (route) => {
    posted = route.request().postData();
    await route.fulfill({ json: { ok: true } });
  });
  await page.goto('contact/');
  const send = page.getByRole('button', { name: /Send/ });
  test.skip(await send.isDisabled(), 'Built without CONTACT_ENDPOINT');
  await send.click();
  await expect(page.locator('.form-status')).toContainText('Please add your name');
  await page.fill('#f-name', 'Test Person');
  await page.fill('#f-company', 'Test Co');
  await page.fill('#f-email', 'test@example.com');
  await page.fill('#f-msg', 'Hello');
  await send.click();
  await expect(page.locator('.form-status')).toContainText('A founder will read your note');
  expect(posted).toContain('Test Co');
});
