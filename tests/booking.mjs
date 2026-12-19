// Run against a production build on loopback, with no live accounts or data.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const origin = 'http://127.0.0.1:3422';
const server = spawn(
  process.execPath,
  ['node_modules/next/dist/bin/next', 'start', '-p', '3422', '-H', '127.0.0.1'],
  { stdio: 'inherit' },
);
let browser;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  for (let n = 0; n < 100; n++) {
    if (server.exitCode !== null) throw Error('Unable to start test build');
    const response = await fetch(origin).catch(() => null);
    if (response?.ok) break;
    await sleep(100);
  }
  const guard = await fetch(origin + '/dashboard', { redirect: 'manual' });
  assert.equal(guard.status, 307);
  assert.equal(new URL(guard.headers.get('location'), origin).pathname, '/login');
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const errors = [];
  const page = await browser.newPage({ timezoneId: 'America/New_York', locale: 'ru-KZ' });
  // Hold the clock away from a half-hour boundary when checking reopened slots.
  const morning = new Date(Date.now() - 86400000);
  morning.setUTCHours(3, 0, 0, 0);
  await page.clock.setFixedTime(morning);
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') console.warn('Browser:', m.text().slice(0, 175));
  });
  const shot = async (name) => {
    if (process.env.SHOTS)
      await page.screenshot({ path: process.env.SHOTS + '/' + name + '.png', fullPage: true });
  };
  const fits = async () =>
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      'Unexpected horizontal scrolling',
    );
  const click = async (name) => page.getByRole('button', { name, exact: true }).click();
  const visible = async (txt) => page.getByText(txt, { exact: true }).first().waitFor();
  await page.goto(origin);
  await fits();
  await shot('home');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(origin);
  await fits();
  await shot('mobile-home');
  await page.goto(origin + '/demo/booking?lang=ru');
  await visible('Выберите услугу');
  await fits();
  await shot('services');
  await click('ҚАЗ');
  await visible('Қызметті таңдаңыз');
  await click('EN');
  await visible('Choose a service');
  await page.locator('.service').first().click();
  await visible('Choose a specialist');
  assert.deepEqual(await page.locator('.specialist b').allInnerTexts(), ['Али', 'Дана']);
  await shot('team');
  await page.locator('.specialist').first().click();
  await page.locator('.times button').first().waitFor();
  await fits();
  await shot('schedule');
  const selected = () => page.locator('.days [aria-pressed=true]').getAttribute('aria-label');
  const initialDay = await selected();
  await click('+7');
  assert.notEqual(await selected(), initialDay);
  await click('−7');
  assert.equal(await selected(), initialDay);
  const slot = await page.locator('.times button').first().innerText();
  await click(slot);
  await click('Back');
  await click(slot);
  await click('Create test booking');
  await visible('Test booking saved');
  await fits();
  await shot('receipt');
  const url = page.url();
  assert.match(url, /#visit=/);
  await page.reload();
  await visible('Test booking saved');
  await page.getByRole('link', { name: 'View as shop owner' }).click();
  await visible('Расписание салона');
  await fits();
  await shot('owner');
  assert((await page.locator('article').first().innerText()).includes(slot));
  await page.goto(origin + '/demo/booking?lang=en');
  await page.locator('.service').first().click();
  await page.locator('.specialist').first().click();
  await page.locator('.times button').first().waitFor();
  assert(!(await page.locator('.times button').allInnerTexts()).includes(slot));
  await click('Back');
  await page.locator('.specialist').last().click();
  await click(slot);
  await click('Create test booking');
  await visible('Test booking saved');
  await page.getByRole('link', { name: 'View as shop owner' }).click();
  await page.locator('article').nth(1).waitFor();
  for (const visit of await page.locator('article').allInnerTexts()) assert(visit.includes(slot));
  await shot('two-staff');
  await page.goto(url);
  await click('Cancel booking');
  await click('Yes, cancel');
  await visible('Booking cancelled');
  await page.reload();
  await visible('Booking cancelled');
  await page.getByRole('link', { name: 'Book again' }).click();
  await page.locator('.service').first().click();
  await page.locator('.specialist').first().click();
  await visible(slot);
  assert.deepEqual(errors, []);
  console.log(
    'PASS dashboard guard, mobile demo, languages, receipt, persistence, cancellation and reopening',
  );
  if (process.env.FIXTURE === 'local') {
    const { checkPublic } = await import('./public-fixture.mjs');
    await checkPublic(page, origin, shot);
    assert.deepEqual(errors, []);
  }
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}
