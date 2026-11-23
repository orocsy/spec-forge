import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { chromium, webkit } from 'playwright';

const port = Number(process.env.MOBILE_CHECK_PORT ?? 43879);
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535, 'Invalid mobile check port');
const base = 'http://127.0.0.1:' + port;
const dist = new URL('../dist/', import.meta.url);
const paths = (await readdir(dist, { recursive: true }))
  .map((name) => name.replaceAll('\\', '/'))
  .filter((name) => name.endsWith('.html') && name !== '404.html')
  .map((name) => '/' + name.replace(/(^|\/)index\.html$/, '$1'))
  .sort();
assert.ok(paths.includes('/'), 'Build the site before running the mobile check');

const previewEntry = new URL('../lead/local-preview.mjs', import.meta.url);
const hasLeads = existsSync(previewEntry) && paths.includes('/contact/');
const dataDir = await mkdtemp(join(tmpdir(), 'astro-site-mobile-'));
const require = createRequire(import.meta.url);
const preview = hasLeads
  ? ['lead/local-preview.mjs']
  : [
      join(dirname(require.resolve('astro/package.json')), 'bin', 'astro.mjs'),
      'preview', '--host', '127.0.0.1', '--port', String(port), '--ignore-lock',
    ];
const server = spawn(process.execPath, preview, {
  env: { ...process.env, PREVIEW_PORT: String(port), PREVIEW_DATA_DIR: dataDir },
  stdio: ['ignore', 'inherit', 'inherit'],
});
const serverClosed = new Promise((resolve) => server.once('close', resolve));
const evidence = process.env.MOBILE_CHECK_SCREENSHOTS;
const missingPath = '/__missing_mobile_check__/';

async function waitForPreview() {
  for (let attempt = 0; attempt < 50; attempt++) {
    assert.equal(server.exitCode, null, 'Preview server stopped');
    if (await fetch(base, { signal: AbortSignal.timeout(300) }).then((r) => r.ok).catch(() => false)) return;
    await setTimeout(100);
  }
  assert.fail('Preview server did not respond');
}

async function inspect(page, label) {
  assert.equal(await page.locator('h1:visible').count(), 1, label + ' has one visible heading');
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  assert.ok(fits, label + ' overflows the mobile viewport');
  for (const image of await page.locator('main img').all()) {
    await image.scrollIntoViewIfNeeded();
    assert.ok(await image.evaluate((img) => img.complete && img.naturalWidth > 0), label + ' has an unloaded image');
  }
  if (evidence) {
    const filename = label.replace(/[^a-z0-9-]+/gi, '_') + '.png';
    await page.screenshot({ path: join(evidence, filename), fullPage: true });
  }
}

async function submit(page, company, email, message) {
  await page.locator('[name=company]').fill(company);
  await page.locator('[name=email]').fill(email);
  await page.locator('[name=message]').fill(message);
  const [response] = await Promise.all([
    page.waitForNavigation(),
    page.locator('form button[type=submit]').click(),
  ]);
  assert.ok(response);
  return response.status();
}

async function checkLeads(page, label) {
  await page.locator('header a[href="/contact/"]').click();
  const company = 'Mobile test ' + randomUUID();
  const email = 'mobile@example.test';
  await page.locator('form button[type=submit]').click();
  assert.equal(await page.locator('form input:invalid').count(), 2);
  assert.equal(await submit(page, ' ', email, 'Test message'), 400);
  await inspect(page, label + '-inquiry-error');
  await page.locator('main a[href="/contact/"]').click();
  assert.equal(await submit(page, company, email, 'Test message'), 201);
  await inspect(page, label + '-inquiry-receipt');
  const receipt = await page.locator('main code').innerText();
  assert.match(receipt, /^[0-9a-f-]{36}$/i);
  await page.locator('main a[href="/contact/"]').click();
  assert.equal(await submit(page, company, email, 'Test message'), 200);
  assert.equal(await page.locator('main code').innerText(), receipt);
}

try {
  await waitForPreview();
  for (const [engine, widths] of [[chromium, [320, 412]], [webkit, [390]]]) {
    const browser = await engine.launch();
    try {
      for (const width of widths) {
        const name = engine.name() + '-' + width;
        const page = await browser.newPage({
          viewport: { width, height: 850 },
          isMobile: true,
          hasTouch: true,
          javaScriptEnabled: false,
        });
        for (const path of paths) {
          assert.equal((await page.goto(base + path)).status(), 200, path);
          await inspect(page, name + path);
        }
        assert.equal((await page.goto(base + missingPath)).status(), 404);
        await inspect(page, name + '-404');
        await page.locator('main a[href="/"]').click();
        assert.equal(new URL(page.url()).pathname, '/');
        const services = page.locator('main a[href^="/services/"]');
        if (await services.count()) {
          const service = await services.first().getAttribute('href');
          await services.first().click();
          assert.equal(new URL(page.url()).pathname, service);
        }
        if (hasLeads) await checkLeads(page, name);
        await page.close();
        console.log(name + ': ' + paths.length + ' pages, 404' + (hasLeads ? ', inquiry validation, receipt and repeat' : ''));
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  server.kill('SIGTERM');
  await serverClosed;
  await rm(dataDir, { recursive: true, force: true });
}
