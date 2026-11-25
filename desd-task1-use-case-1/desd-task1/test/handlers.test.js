'use strict';
// Tests the job handlers with FAKE jobs, against the real mock certification service,
// and checks every job type used in the BPMN files has a handler.
const test = require('node:test');
const assert = require('node:assert');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
process.env.PRODUCT_DB = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'h-')), 'p.json');

const { handlers } = require('../src/handlers');
const { createServer } = require('../src/mock-cert-service');

// A fake Zeebe job that records which completion method the handler called.
function fakeJob(variables, customHeaders = {}) {
  const job = { variables, customHeaders, result: null };
  job.complete = async (v = {}) => { job.result = { kind: 'complete', vars: v }; };
  job.fail = async (f) => { job.result = { kind: 'fail', info: f }; };
  job.error = async (c) => { job.result = { kind: 'error', code: c }; };
  return job;
}
const run = async (type, vars, headers) => { const j = fakeJob(vars, headers); await handlers[type](j); return j.result; };

const listing = {
  productName: 'Carrots', description: 'Fresh', category: 'vegetables', price: 2.5, quantity: 10,
  availabilityStart: '2026-01-01', availabilityEnd: '2099-12-31', farmOrigin: 'Chew Valley', organicClaimed: false,
};

test('every BPMN job type has a handler', () => {
  const dir = path.join(__dirname, '..', 'processes');
  for (const f of fs.readdirSync(dir)) {
    const types = [...fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/taskDefinition type="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(types.length > 0, f);
    for (const t of types) assert.ok(handlers[t], `no handler for job type "${t}" used in ${f}`);
  }
});

test('validate-listing returns isValid, message and resets the retry counter', async () => {
  const ok = await run('validate-listing', listing);
  assert.strictEqual(ok.vars.isValid, true);
  assert.strictEqual(ok.vars.verificationAttempts, 0);
  const bad = await run('validate-listing', { ...listing, productName: '' });
  assert.strictEqual(bad.vars.isValid, false);
  assert.match(bad.vars.validationMessage, /Product name/);
});

test('verify-organic-certificate: valid, rejected and outage paths', async () => {
  const server = createServer();
  await new Promise((r) => server.listen(0, r));
  process.env.CERT_SERVICE_URL = `http://localhost:${server.address().port}/verify`;
  try {
    assert.strictEqual((await run('verify-organic-certificate', { certificateNumber: 'ORG-1234' })).vars.organicVerified, true);
    const rej = await run('verify-organic-certificate', { certificateNumber: 'FAKE-1' });
    assert.strictEqual(rej.vars.organicVerified, false);
    assert.match(rej.vars.validationMessage, /rejected/);
    const out = await run('verify-organic-certificate', { certificateNumber: 'ORG-9999' });
    assert.deepStrictEqual([out.kind, out.code], ['error', 'VERIFICATION_UNAVAILABLE']);
  } finally { server.close(); }
});

test('publish then stock rules: zero -> UNAVAILABLE, refill in season -> AVAILABLE', async () => {
  const pub = await run('publish-product', { ...listing, organicClaimed: true, organicVerified: true });
  const id = pub.vars.productId;
  assert.deepStrictEqual([pub.vars.productStatus, pub.vars.organicCertified], ['AVAILABLE', true]);

  let up = await run('update-stock', { productId: id, quantity: 0 });
  assert.strictEqual(up.vars.quantity, 0);                       // gateway "Stock is zero?" -> yes
  await run('set-product-status', { productId: id }, { status: 'UNAVAILABLE' });

  up = await run('update-stock', { productId: id, quantity: 25 });
  assert.deepStrictEqual([up.vars.inSeason, up.vars.currentStatus], [true, 'UNAVAILABLE']); // gateway -> yes
  const back = await run('set-product-status', { productId: id }, { status: 'AVAILABLE' });
  assert.strictEqual(back.vars.productStatus, 'AVAILABLE');

  const missing = await run('update-stock', { productId: 'P-9999', quantity: 1 });
  assert.strictEqual(missing.kind, 'fail');
});

test('organic badge is NOT granted when claimed but unverified', async () => {
  const pub = await run('publish-product', { ...listing, organicClaimed: true, organicVerified: false });
  assert.strictEqual(pub.vars.organicCertified, false);
});
