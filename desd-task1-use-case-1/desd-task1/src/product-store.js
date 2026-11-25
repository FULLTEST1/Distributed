'use strict';
/**
 * product-store.js - a tiny JSON-file "database" for published products.
 *
 * WHY: the assignment is about process automation, so persistence is deliberately simple.
 * Swap this module for PostgreSQL/MongoDB later without touching the BPMN or the handlers
 * (they only call createProduct / getProduct / updateProduct / listProducts).
 *
 * FILE FORMAT: { "nextId": 3, "products": { "P-0001": { ... }, "P-0002": { ... } } }
 * LOCATION: env PRODUCT_DB, default ./data/products.json (read on every call so tests can
 * point it at a temp file).
 */
const fs = require('node:fs');
const path = require('node:path');

const dbPath = () => path.resolve(process.env.PRODUCT_DB || './data/products.json');

function load() {
  try {
    return JSON.parse(fs.readFileSync(dbPath(), 'utf8'));
  } catch {
    return { nextId: 1, products: {} }; // first run: no file yet
  }
}

function save(db) {
  fs.mkdirSync(path.dirname(dbPath()), { recursive: true });
  fs.writeFileSync(dbPath(), JSON.stringify(db, null, 2));
}

// Adds a product and returns it with a generated id such as "P-0001".
function createProduct(fields) {
  const db = load();
  const id = `P-${String(db.nextId).padStart(4, '0')}`;
  db.nextId += 1;
  db.products[id] = { id, ...fields, createdAt: new Date().toISOString() };
  save(db);
  return db.products[id];
}

const getProduct = (id) => load().products[id] || null;

// Merges `patch` into an existing product; returns the updated product (or null if unknown).
function updateProduct(id, patch) {
  const db = load();
  if (!db.products[id]) return null;
  db.products[id] = { ...db.products[id], ...patch, updatedAt: new Date().toISOString() };
  save(db);
  return db.products[id];
}

const listProducts = () => Object.values(load().products);

module.exports = { createProduct, getProduct, updateProduct, listProducts };
