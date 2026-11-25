'use strict';
/**
 * start-instance.js - starts demo scenarios without typing into forms.
 *
 * Usage:  npm run start-instance -- <scenario> [productId] [quantity]
 *
 * Listing scenarios (process "product_listing"):
 *   valid             clean non-organic product        -> published straight away
 *   invalid           missing name, negative price     -> correction user task in Tasklist
 *   organic-ok        certificate ORG-1234             -> verified, organic badge
 *   organic-rejected  certificate FAKE-1               -> rejected, correction task
 *   organic-outage    certificate ORG-9999 (HTTP 503) -> 3 retries, then manual admin task
 * Stock scenarios (process "inventory_update"):
 *   stock-zero <id>        message start event "stock-changed" with quantity 0 (as an order would send)
 *   stock-refill <id> <n>  producer sets quantity n via the process
 *
 * Starting with variables skips the start form; to see the form, start the process from
 * Tasklist instead.
 */
require('dotenv').config();
const { Camunda8 } = require('@camunda8/sdk');

const base = {
  productName: 'Heritage Carrots',
  description: 'Sweet bunched carrots grown near Chew Magna',
  category: 'vegetables',
  price: 2.5,
  quantity: 40,
  availabilityStart: '2026-11-01',
  availabilityEnd: '2027-02-28',
  farmOrigin: 'Chew Valley, Bristol',
  harvestDate: '2026-11-20',
  allergens: 'None',
  bestBefore: '2026-12-05',
  organicClaimed: false,
};

const listing = {
  valid: base,
  invalid: { ...base, productName: '', price: -1 },
  'organic-ok': { ...base, organicClaimed: true, certificateNumber: 'ORG-1234' },
  'organic-rejected': { ...base, organicClaimed: true, certificateNumber: 'FAKE-1' },
  'organic-outage': { ...base, organicClaimed: true, certificateNumber: 'ORG-9999' },
};

(async () => {
  const [scenario, productId, qty] = process.argv.slice(2);
  const zeebe = new Camunda8().getZeebeGrpcApiClient();

  if (listing[scenario]) {
    const r = await zeebe.createProcessInstance({ bpmnProcessId: 'product_listing', variables: listing[scenario] });
    console.log('Started product_listing, instance', r.processInstanceKey);
  } else if (scenario === 'stock-zero') {
    await zeebe.publishStartMessage({ name: 'stock-changed', variables: { productId, quantity: 0 } });
    console.log(`Published stock-changed for ${productId} (quantity 0)`);
  } else if (scenario === 'stock-refill') {
    const r = await zeebe.createProcessInstance({
      bpmnProcessId: 'inventory_update',
      variables: { productId, quantity: Number(qty) },
    });
    console.log('Started inventory_update, instance', r.processInstanceKey);
  } else {
    console.error('Unknown scenario. See the header of scripts/start-instance.js');
    process.exit(1);
  }
  await zeebe.close();
})().catch((e) => { console.error(e); process.exit(1); });
