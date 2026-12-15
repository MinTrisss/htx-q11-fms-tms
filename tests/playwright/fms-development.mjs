// Run against the local development app: node tests/playwright/fms-development.mjs
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const origin = process.env.FMS_TEST_ORIGIN ?? 'http://127.0.0.1:13000';
const base = `${origin}/main`;
const block = fs
  .readFileSync('config.yml', 'utf8')
  .split('initialAdmin:')[1]
  .split('\n\n')[0];
const credential = (key) =>
  block.match(new RegExp('^\\s+' + key + ':\\s*([^#\\n]+)', 'm'))[1].trim();
const browser = await chromium.launch({
  executablePath:
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  locale: 'vi-VN',
  timezoneId: 'Asia/Ho_Chi_Minh',
});
const page = await context.newPage();
page.setDefaultTimeout(30000);
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
fs.mkdirSync('output/fms', { recursive: true });
try {
  const login = await context.request.post(
    `${base}/api/auth/sign-in/username`,
    {
      headers: { Origin: origin },
      data: {
        username: credential('username'),
        password: credential('password'),
      },
    },
  );
  assert.equal(login.status(), 200, 'Initial administrator can sign in');
  await page.goto(`${base}/fms/dashboard`);
  await page
    .getByRole('heading', { name: 'Tổng quan đội xe', exact: true })
    .waitFor();
  await page.screenshot({
    path: 'output/fms/dashboard-desktop.png',
    fullPage: true,
  });
  console.log('Dashboard desktop rendered');
  if (!process.env.FMS_READ_ONLY) {
    const code = `E2E${Date.now()}`;
    const fixtures = {
      code,
      previous: fs.existsSync('output/fms/test-fixtures.json')
        ? JSON.parse(fs.readFileSync('output/fms/test-fixtures.json', 'utf8'))
        : null,
    };
    const save = async (entity) => {
      const response = page.waitForResponse(
        (r) =>
          r.request().method() === 'POST' &&
          r.url().endsWith(`/api/fms/records/${entity}`),
      );
      await page.getByRole('button', { name: 'Lưu', exact: true }).click();
      const r = await response;
      assert.equal(r.status(), 200, await r.text());
      const row = (await r.json()).data;
      fixtures[entity] = row.id;
      fs.writeFileSync(
        'output/fms/test-fixtures.json',
        JSON.stringify(fixtures),
      );
      await page.waitForURL(`${base}/fms/${entity}`);
      return row;
    };
    await page.goto(`${base}/fms/owners/new`);
    await page.getByLabel('Mã chủ xe', { exact: false }).fill(`${code}-O`);
    await page
      .getByLabel('Họ và tên', { exact: false })
      .fill('KIỂM THỬ FMS - CHỦ XE');
    await page.getByLabel('Số điện thoại', { exact: true }).fill('0900000000');
    await save('owners');
    console.log('Owner created through UI');
    await page.getByRole('link', { name: `${code}-O`, exact: true }).click();
    await page.getByRole('link', { name: 'Chỉnh sửa', exact: true }).click();
    await page.getByLabel('Số điện thoại', { exact: true }).fill('0900000001');
    const edited = page.waitForResponse(
      (r) =>
        r.request().method() === 'PUT' &&
        r.url().includes('/api/fms/records/owners/'),
    );
    await page.getByRole('button', { name: 'Lưu', exact: true }).click();
    assert.equal((await edited).status(), 200);
    await page.waitForURL(`${base}/fms/owners`);
    await page.reload();
    await page.getByText('0900000001', { exact: true }).first().waitFor();
    console.log('Owner edit persisted after reload');
    await page.goto(`${base}/fms/drivers/new`);
    await page.getByLabel('Mã tài xế', { exact: false }).fill(`${code}-D`);
    await page
      .getByLabel('Họ và tên', { exact: false })
      .fill('KIỂM THỬ FMS - TÀI XẾ');
    await save('drivers');
    await page.goto(`${base}/fms/vehicles/new`);
    await page.getByLabel('Mã phương tiện', { exact: false }).fill(`${code}-V`);
    await page.getByLabel('Biển số', { exact: false }).fill(code);
    await page.getByRole('combobox', { name: 'Chủ xe', exact: true }).click();
    await page.getByRole('option', { name: new RegExp(`${code}-O`) }).click();
    await save('vehicles');
    console.log('Driver and vehicle created through UI');
    const chooseToday = async (label) => {
      await page.getByLabel(label, { exact: false }).click();
      const today = new Intl.DateTimeFormat('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
      }).format(new Date());
      await page.locator(`button[data-day="${today}"]`).click();
    };
    await page.goto(
      `${base}/fms/assignments/new?vehicleId=${fixtures.vehicles}`,
    );
    await page.getByRole('combobox', { name: 'Tài xế', exact: true }).click();
    await page.getByRole('option', { name: new RegExp(`${code}-D`) }).click();
    await chooseToday('Ngày bắt đầu');
    const assigned = page.waitForResponse(
      (r) =>
        r.request().method() === 'POST' && r.url().endsWith('/api/fms/assign'),
    );
    await page.getByRole('button', { name: 'Lưu', exact: true }).click();
    assert.equal((await assigned).status(), 200);
    console.log('Driver assignment created through UI date picker');
    await page.goto(`${base}/fms/badges/new?vehicleId=${fixtures.vehicles}`);
    await page.getByLabel('Số phù hiệu', { exact: false }).fill(`${code}-PH`);
    await chooseToday('Ngày cấp');
    await chooseToday('Ngày hết hạn');
    const renewed = page.waitForResponse(
      (r) =>
        r.request().method() === 'POST' && r.url().endsWith('/api/fms/renew'),
    );
    await page.getByRole('button', { name: 'Lưu', exact: true }).click();
    assert.equal((await renewed).status(), 200);
    console.log('Badge issued through UI date picker');
    await page.goto(`${base}/fms/vehicles/${fixtures.vehicles}`);
    const uploaded = page.waitForResponse(
      (r) =>
        r.request().method() === 'POST' &&
        r.url().includes('/api/fms/attachments/vehicles/'),
    );
    await page.getByLabel('Tải tệp lên', { exact: true }).setInputFiles({
      name: 'FMS-E2E.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('FMS browser attachment test'),
    });
    assert.equal((await uploaded).status(), 200);
    await page.getByText('FMS-E2E.txt', { exact: true }).waitFor();
    await page.screenshot({
      path: 'output/fms/vehicle-detail-desktop.png',
      fullPage: true,
    });
    console.log('Attachment uploaded through UI');
    await page.goto(`${base}/settings/fms`);
    const checked = page.waitForResponse(
      (r) =>
        r.request().method() === 'POST' && r.url().endsWith('/api/fms/check'),
    );
    await page
      .getByRole('button', { name: 'Kiểm tra ngay', exact: true })
      .click();
    const checkResponse = await checked;
    assert.equal(checkResponse.status(), 200);
    const check = (await checkResponse.json()).data;
    assert.equal(check.submitted, 1);
    assert.equal(check.failed, 0);
    console.log('Real notification accepted for the configured administrator');
  }
  for (const entity of [
    'owners',
    'drivers',
    'vehicles',
    'assignments',
    'badges',
    'logs',
  ]) {
    const loaded = page.waitForResponse(
      (r) =>
        r.request().method() === 'GET' &&
        r.url().includes(`/api/fms/records/${entity}?`),
    );
    await page.goto(`${base}/fms/${entity}`);
    assert.equal((await loaded).status(), 200, `${entity} API loaded`);
    await page.getByRole('heading', { level: 1 }).waitFor();
    assert.equal(
      await page.getByRole('alert').count(),
      0,
      `${entity} has no load error`,
    );
    console.log(`List ${entity} rendered`);
  }
  await page.goto(`${base}/settings/fms`);
  await page
    .getByRole('heading', { name: 'Cài đặt FMS', exact: true })
    .waitFor();
  await page.screenshot({
    path: 'output/fms/settings-desktop.png',
    fullPage: true,
  });
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(`${base}/fms/dashboard`);
  await page
    .getByRole('heading', { name: 'Tổng quan đội xe', exact: true })
    .waitFor();
  await page.screenshot({
    path: 'output/fms/dashboard-mobile.png',
    fullPage: true,
  });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    'Dashboard fits phone width',
  );
  await page.setViewportSize({ width: 390, height: 844 });
  const tracked =
    !process.env.FMS_EMPTY_STATE &&
    fs.existsSync('output/fms/test-fixtures.json')
      ? JSON.parse(fs.readFileSync('output/fms/test-fixtures.json', 'utf8'))
      : null;
  await page.goto(
    `${base}/fms/owners${tracked ? `?search=${tracked.code}&pageSize=1&sort=owner_code&direction=asc` : ''}`,
  );
  await page.getByRole('heading', { name: 'Chủ xe', exact: true }).waitFor();
  if (tracked)
    await page
      .getByRole('link', { name: tracked.code + '-O', exact: true })
      .waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    'Owner cards fit phone width',
  );
  await page.screenshot({
    path: 'output/fms/owners-mobile.png',
    fullPage: true,
  });
  await page.goto(`${base}/fms/owners/new`);
  const saveButton = page.getByRole('button', { name: 'Lưu', exact: true });
  await saveButton.waitFor();
  const box = await saveButton.boundingBox();
  assert.ok(box.y + box.height <= 844, 'Form footer stays on screen');
  await page.screenshot({
    path: 'output/fms/owner-form-mobile.png',
    fullPage: true,
  });
  await page.goto(`${base}/fms/dashboard`);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.evaluate(() => {
    document.documentElement.classList.remove('light');
    document.documentElement.classList.add('dark');
    document.documentElement.style.colorScheme = 'dark';
  });
  await page.screenshot({
    path: 'output/fms/dashboard-dark.png',
    fullPage: true,
  });
  await page.goto(`${base}/settings/workflows/definitions`);
  await page
    .getByRole('heading', {
      name: 'Kiểm tra và nhắc hạn phù hiệu',
      exact: true,
    })
    .waitFor();
  await page.screenshot({
    path: 'output/fms/workflow-definition.png',
    fullPage: true,
  });
  assert.deepEqual(errors, [], 'No browser runtime errors');
  console.log('FMS browser checks passed');
} catch (error) {
  await page.screenshot({ path: 'output/fms/failure.png', fullPage: true });
  console.error('Browser failure at', page.url(), errors);
  throw error;
} finally {
  await context.request.post(`${base}/api/auth/sign-out`, {
    headers: { Origin: origin },
    data: {},
  });
  await browser.close();
}
