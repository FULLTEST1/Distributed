'use strict';
// Unit tests for src/inventory.js
const test = require('node:test');
const assert = require('node:assert');
const { isInSeason, initialStatus } = require('../src/inventory');

test('inside the period (inclusive of both ends)', () => {
  assert.ok(isInSeason('2026-11-01', '2027-02-28', new Date('2026-11-24')));
  assert.ok(isInSeason('2026-11-01', '2027-02-28', new Date('2026-11-01')));
  assert.ok(isInSeason('2026-11-01', '2027-02-28', new Date('2027-02-28')));
});
test('outside the period or missing dates', () => {
  assert.ok(!isInSeason('2026-11-01', '2027-02-28', new Date('2026-10-31')));
  assert.ok(!isInSeason('2026-11-01', '2027-02-28', new Date('2027-03-01')));
  assert.ok(!isInSeason(undefined, undefined));
});
test('initial status depends on quantity', () => {
  assert.strictEqual(initialStatus(5), 'AVAILABLE');
  assert.strictEqual(initialStatus(0), 'UNAVAILABLE');
});
