import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createLeadHandler } from './handler.mjs';
import { openLocalStore } from './local-store.mjs';

const origin = 'http://127.0.0.1:4321';
const body = new URLSearchParams({ company: 'Example', email: 'owner@example.com', message: 'Request a sample' });
const submit = ({ source = origin, payload = body } = {}) => new Request(origin + '/api/leads', {
  method: 'POST', headers: { origin: source }, body: payload,
});

test('only committed records get a receipt, repeat reuses it after restart', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'site-lead-'));
  const path = join(dir, 'lead.sqlite');
  try {
    const firstStore = openLocalStore(path);
    const first = await createLeadHandler({ origin, store: firstStore })(submit());
    assert.equal(first.status, 201);
    const receipt = (await first.text()).match(/<code>([\w-]+)<\/code>/)?.[1];
    assert.ok(receipt);
    firstStore.close();
    const secondStore = openLocalStore(path);
    const handler = createLeadHandler({ origin, store: secondStore });
    assert.equal((await handler(submit({ source: 'https://other.example' }))).status, 403);
    assert.equal((await handler(submit({ payload: new URLSearchParams({ email: 'bad' }) }))).status, 400);
    assert.equal((await handler(submit({ payload: new URLSearchParams({ message: 'x'.repeat(13000) }) }))).status, 413);
    const repeated = await handler(submit());
    assert.equal(repeated.status, 200);
    assert.match(await repeated.text(), new RegExp(receipt));
    secondStore.close();
    const read = new DatabaseSync(path, { readOnly: true });
    assert.equal(read.prepare('SELECT COUNT(*) AS count FROM inquiries').get().count, 1);
    assert.equal(read.prepare('SELECT company FROM inquiries WHERE id = ?').get(receipt).company, 'Example');
    read.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('write failure does not report receipt', async () => {
  const handler = createLeadHandler({
    origin, store: { save() { throw new Error('store unavailable'); } },
  });
  const response = await handler(submit());
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /<code>/);
});
