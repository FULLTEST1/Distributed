'use strict';
// Unit tests for src/validation.js - run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const { validateListing } = require('../src/validation');

const good = {
  productName: 'Carrots', description: 'Fresh', category: 'vegetables', price: 2.5, quantity: 10,
  availabilityStart: '2026-11-01', availabilityEnd: '2027-02-28', farmOrigin: 'Chew Valley',
  harvestDate: '2026-11-20', bestBefore: '2026-12-05', organicClaimed: false,
};

test('a complete listing has no errors', () => assert.deepStrictEqual(validateListing(good), []));
test('missing name is reported', () => assert.ok(validateListing({ ...good, productName: ' ' }).length === 1));
test('price must be positive', () => assert.ok(validateListing({ ...good, price: 0 }).some((e) => /Price/.test(e))));
test('quantity must be a whole number >= 0', () => {
  assert.ok(validateListing({ ...good, quantity: -1 }).some((e) => /Quantity/.test(e)));
  assert.ok(validateListing({ ...good, quantity: 1.5 }).some((e) => /Quantity/.test(e)));
  assert.deepStrictEqual(validateListing({ ...good, quantity: 0 }), []); // zero stock is allowed
});
test('unknown category is rejected', () => assert.ok(validateListing({ ...good, category: 'toys' }).length === 1));
test('availability end before start is rejected', () =>
  assert.ok(validateListing({ ...good, availabilityEnd: '2026-10-01' }).some((e) => /end date/.test(e))));
test('best-before before harvest is rejected', () =>
  assert.ok(validateListing({ ...good, bestBefore: '2026-11-01' }).some((e) => /Best-before/.test(e))));
test('organic claim needs a certificate number', () =>
  assert.ok(validateListing({ ...good, organicClaimed: true }).some((e) => /certificate/.test(e))));
