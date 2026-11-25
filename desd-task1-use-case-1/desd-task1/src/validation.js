'use strict';
/**
 * validation.js - business rules for a new product listing.
 *
 * WHAT IT DOES
 *   validateListing(listing) returns an array of human-readable error strings.
 *   An empty array means the listing is valid.
 *
 * HOW IT FITS IN
 *   Called by the "validate-listing" job worker (handlers.js), which is the service task
 *   "Validate listing" in processes/product-listing.bpmn. The BPMN gateway "Listing valid?"
 *   then branches on the isValid flag the worker returns.
 *
 * WHY A SEPARATE, PURE FILE
 *   No Camunda or file access here, so it is trivial to unit test (test/validation.test.js).
 *   Rules come straight from Use Case 1: mandatory fields, price/quantity sanity,
 *   availability period, best-before vs harvest date, certificate needed if organic is claimed.
 */

// Categories named in the case study.
const ALLOWED_CATEGORIES = ['vegetables', 'dairy', 'bakery', 'preserves', 'seasonal'];

// Treat undefined, null and whitespace-only strings as "missing".
const isBlank = (v) => v === undefined || v === null || String(v).trim() === '';

// Camunda Forms date fields submit "YYYY-MM-DD" strings.
function isValidDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) && !Number.isNaN(Date.parse(value));
}

function validateListing(l) {
  const errors = [];

  // --- mandatory text fields ---
  if (isBlank(l.productName)) errors.push('Product name is required');
  if (isBlank(l.description)) errors.push('Description is required');
  if (isBlank(l.farmOrigin)) errors.push('Farm origin is required');
  if (!ALLOWED_CATEGORIES.includes(l.category)) {
    errors.push(`Category must be one of: ${ALLOWED_CATEGORIES.join(', ')}`);
  }

  // --- numbers ---
  const price = Number(l.price);
  if (isBlank(l.price) || !Number.isFinite(price) || price <= 0) {
    errors.push('Price must be a number greater than 0');
  }
  const qty = Number(l.quantity);
  if (isBlank(l.quantity) || !Number.isInteger(qty) || qty < 0) {
    errors.push('Quantity must be a whole number of 0 or more');
  }

  // --- availability period (seasonal availability) ---
  if (!isValidDate(l.availabilityStart) || !isValidDate(l.availabilityEnd)) {
    errors.push('Availability start and end dates are required');
  } else if (Date.parse(l.availabilityEnd) < Date.parse(l.availabilityStart)) {
    errors.push('Availability end date cannot be before the start date');
  }

  // --- traceability fields (optional, but must be sensible when given) ---
  if (!isBlank(l.harvestDate) && !isValidDate(l.harvestDate)) {
    errors.push('Harvest date is not a valid date');
  }
  if (!isBlank(l.bestBefore)) {
    if (!isValidDate(l.bestBefore)) {
      errors.push('Best-before date is not a valid date');
    } else if (isValidDate(l.harvestDate) && Date.parse(l.bestBefore) < Date.parse(l.harvestDate)) {
      errors.push('Best-before date cannot be before the harvest date');
    }
  }

  // --- organic claim needs a certificate number to verify ---
  if (l.organicClaimed === true && isBlank(l.certificateNumber)) {
    errors.push('An organic certificate number is required when claiming organic');
  }

  return errors;
}

module.exports = { validateListing, isValidDate, ALLOWED_CATEGORIES };
