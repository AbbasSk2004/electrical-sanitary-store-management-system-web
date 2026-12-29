import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright-core';

// Opt-in only. This suite creates purchases and sales on the seeded test instance.
function localUrl(value) {
  const url = new URL(value);
  assert.equal(url.protocol, 'http:');
  assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname));
  return url.origin;
}
const origin = localUrl(process.env.STORE_TEST_SITE);
localUrl(process.env.BACKEND_URL);
assert.match(process.env.STORE_TEST_DATABASE ?? '', /^[a-z0-9_]+_test$/i);
assert.ok(process.env.STORE_TEST_LOGIN && process.env.STORE_TEST_PASSWORD);

let browser;
before(async () => {
  browser = await chromium.launch({ executablePath: process.env.STORE_TEST_CHROMIUM || undefined });
});
after(async () => { await browser?.close(); });

async function visit(t, locale, phone = false, timezoneId) {
  const context = await browser.newContext({
    baseURL: origin,
    locale,
    timezoneId,
    viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 950 },
    isMobile: phone,
    hasTouch: phone,
  });
  t.after(async () => {
    try {
      await finishNavigation(page);
    } finally {
      await context.close();
    }
  });
  await context.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin || url.pathname.startsWith('/_next/image')) return route.abort();
    return route.continue();
  });
  const page = await context.newPage();
  const errors = [];
  page.setDefaultTimeout(12_000);
  page.on('pageerror', (error) => errors.push(error.message.slice(0, 100)));
  page.on('console', (message) => {
    if (message.type() === 'error' && /hydrat|Minified React/i.test(message.text())) {
      errors.push(message.text().slice(0, 100));
    }
  });
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;
    if (path.startsWith('/api/') && response.status() >= 400) errors.push(path + ' ' + response.status());
  });
  t.after(() => assert.deepEqual(errors, []));
  return page;
}

async function expectLanguage(page, language) {
  const html = page.locator('html');
  assert.equal(await html.getAttribute('lang'), language);
  assert.equal(await html.getAttribute('dir'), language === 'ar' ? 'rtl' : 'ltr');
  await page.locator('button[lang="' + language + '"][aria-pressed="true"]').first().waitFor();
  assert.doesNotMatch((await page.title()) + (await page.locator('body').innerText()), /Demo Environment/i);
}

// A hard navigation or teardown can cancel Next.js prefetch streams. Allow
// them to settle before leaving. Assertions still wait for actual UI elements.
async function finishNavigation(page) {
  if (!page.isClosed() && page.url().startsWith(origin)) await page.waitForLoadState('networkidle');
}

async function open(page, path, language) {
  await finishNavigation(page);
  const response = await page.goto(path);
  assert.ok(response?.ok(), path + ' returned ' + response?.status());
  await expectLanguage(page, language);
  await page.locator('h1').first().waitFor();
  assert.equal(new URL(page.url()).pathname, path);
  // Fields keep an empty live region mounted even when there is no error.
  const alerts = page.locator('main').getByRole('alert');
  assert.deepEqual(await alerts.allInnerTexts(), [], path);
}

async function switchTo(page, language) {
  await finishNavigation(page);
  await Promise.all([
    page.waitForEvent('load'),
    page.getByRole('button', { name: language === 'ar' ? 'العربية' : 'English', exact: true }).first().click(),
  ]);
  await expectLanguage(page, language);
}

async function signIn(page, lang) {
  await open(page, '/admin/login', lang);
  const settings = await page.request.get('/api/public/settings', { headers: { 'Accept-Language': lang } });
  assert.equal(await page.locator('h1').innerText(), (await settings.json()).data.storeName);
  await page.locator('#username').fill(process.env.STORE_TEST_LOGIN);
  await page.locator('#password').fill(process.env.STORE_TEST_PASSWORD);
  const login = page.waitForResponse((r) => r.url().endsWith('/auth/login') && r.request().method() === 'POST');
  await page.locator('button[type="submit"]').click();
  assert.ok((await login).ok(), 'Test admin login must succeed');
  await page.waitForURL(origin + '/admin');
  await expectLanguage(page, lang);
  await page.locator('h1').first().waitFor();
  assert.equal(await page.locator('a.fixed[href^="https://wa.me/"]').count(), 0);
}

async function checkFloatingWhatsApp(page, lang) {
  const link = page.locator('a.fixed[href^="https://wa.me/"]');
  const header = page.locator('header').first();
  assert.equal(await header.locator('a[href^="tel:"], a[href^="https://wa.me/"]').count(), 0);
  assert.equal(await link.textContent(), '');
  assert.equal(await link.locator('svg').count(), 1);
  assert.equal(await link.getAttribute('aria-label'), lang === 'ar' ? 'راسلنا على واتساب' : 'Message us on WhatsApp');
  const { width, height } = page.viewportSize();
  const box = await link.boundingBox();
  const inset = width < 640 ? 16 : 24;
  assert.equal(width - box.x - box.width, inset);
  assert.equal(height - box.y - box.height, inset);
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
  assert.deepEqual(await link.boundingBox(), box);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
}

test('parallel requests render the preferred language without sharing translations', async () => {
  await Promise.all(Array.from({ length: 12 }, async (_, i) => {
    const tag = ['en-US', 'fr-FR, ar;q=0.8', 'ar-LB'][i % 3];
    const response = await fetch(origin + '/categories', { headers: { 'Accept-Language': tag } });
    const body = await response.text();
    assert.equal(response.status, 200);
    assert.equal(body.match(/<h1[^>]*>([^<]*)/)?.[1], tag === 'ar-LB' ? 'التصنيفات' : 'Categories');
  }));
});

test('phone Arabic, manual English, navigation, refresh and login switch', async (t) => {
  const page = await visit(t, 'ar-LB', true);
  await open(page, '/categories', 'ar');
  assert.equal(await page.locator('h1').innerText(), 'التصنيفات');
  await page.locator('button[aria-controls="public-mobile-menu"]').click();
  await page.locator('#public-mobile-menu').waitFor();
  await checkFloatingWhatsApp(page, 'ar');
  await switchTo(page, 'en');
  await checkFloatingWhatsApp(page, 'en');
  assert.equal(await page.locator('h1').innerText(), 'Categories');
  await open(page, '/products', 'en');
  await finishNavigation(page);
  await page.reload();
  await expectLanguage(page, 'en');
  await open(page, '/admin/login', 'en');
  await switchTo(page, 'ar');
  await finishNavigation(page);
  await page.reload();
  await expectLanguage(page, 'ar');
});

test('unsupported browser language starts in English', async (t) => {
  const page = await visit(t, 'fr-FR');
  await open(page, '/categories', 'en');
  assert.equal(await page.locator('h1').innerText(), 'Categories');
});

for (const lang of ['en', 'ar']) {
  test('public and authenticated routes in ' + lang, async (t) => {
    const page = await visit(t, lang === 'en' ? 'en-GB' : 'ar-SA');
    for (const path of ['/', '/contact', '/categories', '/products']) {
      await open(page, path, lang);
      if (path === '/') await checkFloatingWhatsApp(page, lang);
      if (path === '/categories') assert.equal(await page.locator('main img').count(), 0);
      if (['/categories', '/products'].includes(path)) {
        const href = await page.locator('main a[href^="' + path + '/"]').first().getAttribute('href');
        assert.ok(href);
        await open(page, new URL(href, origin).pathname, lang);
        if (path === '/products') {
          const label = lang === 'ar' ? 'اطلب عبر واتساب' : 'Order via WhatsApp';
          const order = page.locator('main').getByRole('link', { name: label, exact: true }).first();
          const link = new URL(await order.getAttribute('href'));
          assert.equal(link.origin, 'https://wa.me');
          assert.match(link.pathname, /^\/\d+$/);
          const message = link.searchParams.get('text');
          assert.ok(message?.includes(await page.locator('main h1').innerText()));
          assert.ok(message.includes(lang === 'ar' ? 'السعر:' : 'Price:'));
          // The message can contain an Arabic slug while the address bar URL is encoded.
          assert.equal(new URL(message.split('\n').at(-1)).href, page.url());
        }
      }
    }
    await signIn(page, lang);
    assert.equal(await page.locator('h1').first().innerText(), lang === 'ar' ? 'لوحة التحكم' : 'Dashboard');
    for (const part of ['categories', 'products', 'products/new', 'suppliers', 'purchases', 'purchases/new',
      'purchases/returns', 'sales', 'sales/new', 'sales/returns', 'inventory', 'inventory/adjustments',
      'expenses', 'reports', 'settings']) {
      const path = '/admin/' + part;
      await open(page, path, lang);
      if (part === 'products/new') {
        await page.locator('button[type="submit"]').first().click();
        await page.getByText(lang === 'ar' ? 'المنتج بحاجة إلى اسم' : 'Product needs a name', { exact: true }).first().waitFor();
      }
      if (['products', 'sales', 'purchases'].includes(part)) {
        const href = await page.locator('a[href^="' + path + '/"]:not([href$="/new"]):not([href$="/returns"])').first().getAttribute('href');
        await open(page, href, lang);
        if (part === 'products') {
          await page.locator('#nameAr').waitFor();
          const en = await page.locator('#name').inputValue();
          const ar = await page.locator('#nameAr').inputValue();
          const detail = await page.request.get('/api' + new URL(page.url()).pathname);
          assert.ok(detail.ok());
          const { data } = await detail.json();
          assert.ok(en || ar, 'A product requires at least one language');
          assert.equal(en, data.nameEn ?? '');
          assert.equal(ar, data.nameAr ?? '');
          assert.equal(await page.locator('#name').getAttribute('dir'), 'ltr');
          assert.equal(await page.locator('#nameAr').getAttribute('dir'), 'rtl');
        }
      }
    }
  });
}

test('local dates cross UTC midnight and clearing a filter omits that bound', async (t) => {
  const page = await visit(t, 'en-GB', false, 'Asia/Beirut');
  await signIn(page, 'en');
  await page.clock.setFixedTime(new Date('2026-12-31T22:30:00.000Z'));
  for (const list of ['sales', 'purchases', 'expenses']) {
    const path = '/admin/' + list;
    const responseFor = () => page.waitForResponse((r) => new URL(r.url()).pathname === '/api' + path);
    const initial = responseFor();
    await open(page, path, 'en');
    const dates = page.locator('main input[type="date"]');
    const expenses = list === 'expenses';
    assert.equal(await dates.first().inputValue(), expenses ? '2027-01-01' : '2026-12-03');
    assert.equal(await dates.nth(1).inputValue(), '2027-01-01');
    const params = new URL((await initial).url()).searchParams;
    assert.equal(params.get('from'), expenses ? '2026-12-31T22:00:00.000Z' : '2026-12-02T22:00:00.000Z');
    assert.equal(params.get('to'), '2027-01-01T21:59:59.999Z');
    const filtered = responseFor();
    await dates.first().fill('');
    const changed = await filtered;
    assert.equal(changed.ok(), true);
    assert.equal(new URL(changed.url()).searchParams.has('from'), false);
    await changed.finished();
  }
});

test('Arabic expense categories preserve the English name when a translation is cleared', async (t) => {
  const page = await visit(t, 'ar-LB');
  await signIn(page, 'ar');
  await open(page, '/admin/expenses', 'ar');
  await page.getByRole('button', { name: 'التصنيفات', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const english = dialog.locator('#expense-category-name');
  const arabic = dialog.locator('#expense-category-name-ar');
  const suffix = Date.now();
  const base = 'Test delivery ' + suffix;
  const translated = 'خدمة التوصيل ' + suffix;
  await english.fill(base);
  await arabic.fill(translated);
  await dialog.getByRole('button', { name: 'إضافة', exact: true }).click();
  await dialog.getByRole('button', { name: 'تعديل ' + translated, exact: true }).click();
  assert.equal(await english.inputValue(), base);
  assert.equal(await arabic.inputValue(), translated);
  await arabic.fill('');
  const changed = page.waitForResponse((r) => r.request().method() === 'PATCH' &&
    r.url().includes('/api/admin/expenses/categories/'));
  await dialog.getByRole('button', { name: 'حفظ التعديلات' }).click();
  const updated = (await (await changed).json()).data;
  assert.equal(updated.name, base);
  assert.equal(updated.nameAr, null);
  await dialog.getByRole('button', { name: 'تعديل ' + base, exact: true }).waitFor();
});

test('Translate checks the session and CSRF token and rejects invalid input', async (t) => {
  const page = await visit(t, 'en-GB');
  const post = (data, headers = {}) => page.request.post('/api/translate', { data, headers: { origin, ...headers } });
  const data = { from: 'en', text: 'New product' };
  assert.equal((await post(data)).status(), 401);
  await signIn(page, 'en');
  assert.equal((await post(data)).status(), 403);
  const cookies = await page.context().cookies();
  const headers = { 'X-CSRF-Token': cookies.find(({ name }) => name === 'admin_csrf').value };
  assert.equal((await post(data, { ...headers, origin: 'https://example.org' })).status(), 403);
  for (const bad of [{ from: 'fr', text: 'test' }, { from: 'en', text: ' ' }, { from: 'ar', text: 'س'.repeat(4001) }]) {
    assert.equal((await post(bad, headers)).status(), 400);
  }
  const response = await post(data, headers);
  assert.equal(response.status(), 200);
  assert.match(response.headers()['cache-control'], /no-store/);
  assert.equal((await response.json()).data.text, 'منتج جديد');
  const product = 'New product. '.repeat(62).trim();
  const light = 'Electric light bulb. '.repeat(38).trim();
  const long = await post({ from: 'en', text: product + '\n\n' + light }, headers);
  assert.equal(long.status(), 200);
  const paragraphs = (await long.json()).data.text.split('\n\n');
  assert.equal(paragraphs.length, 2);
  assert.match(paragraphs[0], /منتج/);
  assert.match(paragraphs[1], /كهربائ/);
});

test('Translate works in both directions without downloading models and protects the other field', async (t) => {
  const page = await visit(t, 'en-GB');
  await signIn(page, 'en');
  const assets = [];
  page.on('request', r => {
    if (/\/translation\/|\.(wasm|spm|bin)$/.test(r.url())) assets.push(r.url());
  });
  const warmup = page.waitForRequest(r => r.url().endsWith('/api/translate'));
  await open(page, '/admin/products/new', 'en');
  assert.deepEqual((await warmup).postDataJSON(), { warmup: true });
  const english = page.locator('#name');
  const arabic = page.locator('#nameAr');
  const intoArabic = page.locator('button[aria-controls="nameAr"]');
  const intoEnglish = page.locator('button[aria-controls="name"]');
  assert.equal(await intoArabic.count(), 0);
  assert.equal(await intoEnglish.count(), 0);
  await english.fill('New product');
  await page.route('**/api/translate', route => route.abort(), { times: 1 });
  await intoArabic.click();
  await page.getByText(/Translation failed/).waitFor();
  assert.equal(await arabic.inputValue(), '');
  assert.equal(await english.inputValue(), 'New product');
  await intoArabic.click();
  await page.waitForFunction(() => document.querySelector('#nameAr').value === 'منتج جديد');
  await arabic.fill('مصباح كهربائي');
  await intoEnglish.click();
  const preview = page.getByRole('group', { name: 'Replace the English text?' });
  await preview.getByText('Electric light bulb').waitFor();
  await preview.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(await english.inputValue(), 'New product');
  await intoEnglish.click();
  await preview.getByRole('button', { name: 'Use translation' }).click();
  assert.equal(await english.inputValue(), 'Electric light bulb');
  assert.equal(await arabic.inputValue(), 'مصباح كهربائي');
  await english.fill('LED light bulb');
  assert.equal(await english.inputValue(), 'LED light bulb');
  await page.locator('#unit').fill('Roll');
  await page.locator('button[aria-controls="unitAr"]').click();
  assert.equal(await page.locator('#unitAr').inputValue(), 'لفّة');
  assert.equal(new URL(page.url()).pathname, '/admin/products/new');
  assert.deepEqual(assets, []);
});

test('Translate handles duplicate category text and independent suggestions in Arabic', async (t) => {
  const page = await visit(t, 'ar-LB', true);
  await signIn(page, 'ar');
  await open(page, '/admin/categories', 'ar');
  await page.getByRole('button', { name: 'إضافة تصنيف' }).click();
  const dialog = page.getByRole('dialog');
  const name = 'صحية وسباكة';
  const description = 'خلاطات وصمامات وأنابيب ووصلات.';
  for (const suffix of ['', '-ar']) {
    await dialog.locator('#category-name' + suffix).fill(name);
    await dialog.locator('#category-description' + suffix).fill(description);
  }
  assert.equal(await dialog.locator('button[aria-controls$="-ar"]').count(), 0);
  await dialog.locator('button[aria-controls="category-name"]').click();
  await dialog.locator('button[aria-controls="category-description"]').click();
  await dialog.getByText('Plumbing & Sanitary').waitFor();
  await dialog.getByText('Mixers, valves, pipes and fittings.').waitFor();
  assert.equal(await dialog.locator('#category-name').inputValue(), name);
  assert.equal(await dialog.locator('#category-description').inputValue(), description);
  await dialog.getByRole('button', { name: 'استخدام الترجمة' }).first().click();
  await dialog.getByRole('button', { name: 'استخدام الترجمة' }).click();
  assert.equal(await dialog.locator('#category-name').inputValue(), 'Plumbing & Sanitary');
  assert.equal(await dialog.locator('#category-description').inputValue(), 'Mixers, valves, pipes and fittings.');
  assert.equal(await dialog.locator('#category-name-ar').inputValue(), name);
  assert.equal(await dialog.locator('#category-description-ar').inputValue(), description);
  await dialog.locator('#category-name-ar').fill('Plumbing & Sanitary');
  assert.equal(await dialog.locator('button[aria-controls="category-name"]').count(), 0);
  await dialog.locator('button[aria-controls="category-name-ar"]').click();
  await dialog.getByRole('button', { name: 'استخدام الترجمة' }).click();
  assert.equal(await dialog.locator('#category-name-ar').inputValue(), name);

  // Exercise both models together, independently of the local glossary.
  await dialog.locator('#category-name').fill('');
  await dialog.locator('#category-name-ar').fill('مصباح كهربائي');
  await dialog.locator('#category-description').fill('New product');
  await dialog.locator('#category-description-ar').fill('');
  await dialog.locator('button[aria-controls]').evaluateAll(buttons => buttons.forEach(button => button.click()));
  await page.waitForFunction(() =>
    document.querySelector('#category-name').value === 'Electric light bulb' &&
    document.querySelector('#category-description-ar').value === 'منتج جديد');
});

test('Translate cancels edited fields, times out promptly and ignores late results', async (t) => {
  const page = await visit(t, 'en-GB');
  await signIn(page, 'en');
  await open(page, '/admin/products/new', 'en');
  await finishNavigation(page);
  const english = page.locator('#name');
  const arabic = page.locator('#nameAr');
  const button = page.locator('button[aria-controls="nameAr"]');
  await english.fill('Water pump');
  async function delayTranslation() {
    const { promise, resolve } = Promise.withResolvers();
    await page.route('**/api/translate', route => resolve(route), { times: 1 });
    await button.click();
    return promise;
  }
  const result = { json: { success: true, data: { text: 'مضخة مياه' } } };
  const cancelled = await delayTranslation();
  await arabic.fill('نص يدوي');
  await cancelled.fulfill(result);
  assert.equal(await button.isEnabled(), true);
  const slow = await delayTranslation();
  await page.getByText(/two seconds/).waitFor({ timeout: 2200 });
  await slow.fulfill(result);
  await finishNavigation(page);
  assert.equal(await english.inputValue(), 'Water pump');
  assert.equal(await arabic.inputValue(), 'نص يدوي');
  assert.equal(await page.getByText('مضخة مياه').count(), 0);
  await page.route('**/api/translate', route =>
    route.fulfill({ json: { success: true, data: { text: 'س'.repeat(201) } } }), { times: 1 });
  await button.click();
  await page.getByText(/exceeds 200 characters/).waitFor();
  assert.equal(await arabic.inputValue(), 'نص يدوي');
});

for (const document of ['purchases', 'sales']) {
  test(document + ' preserve intermediate prices and submit exact decimals through the proxy', async (t) => {
    const page = await visit(t, 'en-US');
    await signIn(page, 'en');
    const purchase = document === 'purchases';
    await open(page, '/admin/' + document + '/new', 'en');
    await page.locator('input[type="search"]').first().waitFor();
    const options = page.locator('main ul li button:enabled');
    const prices = ['10.20', '10.25', '19.99', '0.50'];
    for (let i = 0; i < prices.length; i++) {
      await options.nth(purchase ? 0 : i).click();
      const input = page.locator('input[inputmode="decimal"]').nth(i);
      await input.fill('');
      let typed = '';
      for (const c of prices[i]) {
        await input.pressSequentially(c);
        typed += c;
        assert.equal(await input.inputValue(), typed);
      }
    }
    if (purchase) await page.locator('#purchase-supplier').selectOption({ index: 1 });
    const submit = page.getByRole('button', { name: purchase ? 'Record purchase' : 'Complete sale', exact: true });
    let committed;
    let originalKey;
    if (!purchase) {
      // Let the local API commit, then deliver a truncated response. Submitting
      // unchanged data again must replay that sale through the real proxy.
      const gate = Promise.withResolvers();
      await page.route(origin + '/api/admin/sales', async (route) => {
        originalKey = route.request().headers()['idempotency-key'];
        const response = await route.fetch();
        committed = (await response.json()).data.sale;
        await gate.promise;
        await route.fulfill({ status: 201, contentType: 'application/json', body: '{"success":' });
      }, { times: 1 });
      try {
        await submit.click();
        await page.locator('button[aria-busy="true"]:disabled').first().waitFor();
        assert.ok(await submit.isDisabled());
      } finally {
        gate.resolve();
      }
      await page.getByText(/Save unconfirmed/).waitFor();
    }
    const pending = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/admin/' + document));
    await submit.click();
    const result = await pending;
    assert.equal(result.status(), 201);
    const request = result.request();
    assert.match(request.headers()['idempotency-key'] ?? '', /^[a-f0-9-]{36}$/);
    const field = purchase ? 'unitCost' : 'unitPrice';
    assert.deepEqual(request.postDataJSON().items.map((row) => row[field]), prices);
    const saved = (await result.json()).data[purchase ? 'purchase' : 'sale'];
    assert.equal(Number(saved.totalAmount), 40.94);
    assert.deepEqual(saved.items.map((row) => Number(row[field])).sort(), prices.map(Number).sort());
    await page.waitForURL(origin + '/admin/' + document + '/' + saved.id);
    if (!purchase) {
      assert.equal(request.headers()['idempotency-key'], originalKey);
      assert.equal(saved.id, committed.id);
      const start = page.getByRole('button', { name: 'Record return', exact: true });
      await start.click();
      const dialog = page.getByRole('dialog');
      const inputs = dialog.locator('input[inputmode="numeric"]');
      await inputs.first().waitFor();
      assert.equal(await inputs.count(), prices.length);
      for (const input of await inputs.all()) await input.fill('1');
      await dialog.locator('#return-reason').fill('Test full refund');
      assert.match(await dialog.innerText(), /40\.94 and return 4 units to stock/);
      const refund = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/returns'));
      await dialog.getByRole('button', { name: 'Record return', exact: true }).click();
      const response = await refund;
      assert.equal(response.status(), 201);
      assert.equal((await response.json()).data.totalAmount, '40.94');
      await dialog.waitFor({ state: 'hidden' });
      await start.waitFor({ state: 'hidden' });
    }
  });
}

test('partial supplier credits show only outstanding units and reconcile to the posted cents', async (t) => {
  const page = await visit(t, 'en-US');
  await signIn(page, 'en');
  await open(page, '/admin/purchases/new', 'en');
  await page.locator('main ul li button:enabled').first().click();
  await page.locator('main input[inputmode="numeric"]').first().fill('3');
  await page.locator('main input[inputmode="decimal"]').first().fill('0.335');
  await page.locator('#purchase-supplier').selectOption({ index: 1 });
  const creating = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/purchases'));
  await page.getByRole('button', { name: 'Record purchase', exact: true }).click();
  const created = await creating;
  assert.equal(created.status(), 201);
  const purchase = (await created.json()).data.purchase;
  assert.equal(purchase.totalAmount, '1.01');
  const path = '/admin/purchases/' + purchase.id;
  await page.waitForURL(origin + path);
  const start = page.getByRole('button', { name: 'Return to supplier', exact: true });
  const credits = ['0.34', '0.33', '0.34'];
  for (let i = 0; i < 3; i++) {
    await start.click();
    const dialog = page.getByRole('dialog');
    const quantity = dialog.locator('input[inputmode="numeric"]');
    await quantity.waitFor();
    assert.equal(await dialog.locator('tbody tr td').nth(1).innerText(), String(3 - i));
    await quantity.fill('9');
    assert.equal(await quantity.inputValue(), String(3 - i));
    await quantity.fill('1');
    await dialog.locator('#purchase-return-reason').fill('Test partial credit');
    assert.ok((await dialog.getByText(/Returning goods worth/).innerText()).includes(credits[i]));
    const credit = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/returns'));
    const refreshed = page.waitForResponse((r) => r.request().method() === 'GET' && r.url().endsWith('/api' + path));
    await dialog.getByRole('button', { name: 'Record return', exact: true }).click();
    const response = await credit;
    assert.equal(response.status(), 201);
    assert.equal((await response.json()).data.totalAmount, credits[i]);
    assert.match(response.request().headers()['idempotency-key'] ?? '', /^[a-f0-9-]{36}$/);
    assert.equal((await (await refreshed).json()).data.items[0].returnedQuantity, i + 1);
    await dialog.waitFor({ state: 'hidden' });
  }
  await start.waitFor({ state: 'hidden' });
  await finishNavigation(page);
  await page.reload();
  await page.getByText('Test partial credit', { exact: true }).first().waitFor();
  assert.equal(await start.count(), 0);
  const result = await page.request.get(origin + '/api/admin/inventory/reconciliation');
  assert.equal(result.status(), 200);
  assert.equal((await result.json()).data.meta.total, 0, 'All products must reconcile after returns');
});
