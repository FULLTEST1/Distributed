'use strict';
// Unit tests for src/product-store.js using a throwaway temp file.
const test = require('node:test');
const assert = require('node:assert');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
process.env.PRODUCT_DB = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'store-')), 'p.json');
const store = require('../src/product-store');

test('create, read, update, list', () => {
  const a = store.createProduct({ name: 'A', quantity: 1, status: 'AVAILABLE' });
  const b = store.createProduct({ name: 'B', quantity: 2, status: 'AVAILABLE' });
  assert.deepStrictEqual([a.id, b.id], ['P-0001', 'P-0002']);
  assert.strictEqual(store.getProduct('P-0001').name, 'A');
  assert.strictEqual(store.updateProduct('P-0002', { quantity: 0 }).quantity, 0);
  assert.strictEqual(store.listProducts().length, 2);
  assert.strictEqual(store.getProduct('P-9999'), null);
  assert.strictEqual(store.updateProduct('P-9999', {}), null);
});
