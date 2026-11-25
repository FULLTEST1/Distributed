'use strict';
/**
 * inventory.js - small pure helpers for seasonal availability and stock status.
 *
 * RULES (from Use Case 1)
 *   - stock = 0                      -> product is UNAVAILABLE for new orders
 *   - stock replenished AND the product is still within its seasonal availability
 *     period AND it is currently UNAVAILABLE -> it becomes AVAILABLE again
 *
 * The BPMN process "inventory-update.bpmn" expresses these rules visually with gateways.
 * The workers only compute the facts (quantity, inSeason, currentStatus) that those
 * gateways test, so the model - not hidden code - makes the decision.
 */

// "Is today inside [start, end]?" Dates are ISO strings (YYYY-MM-DD), so plain string
// comparison is correct and avoids time-zone surprises.
function isInSeason(start, end, today = new Date()) {
  if (!start || !end) return false;
  const t = (today instanceof Date ? today : new Date(today)).toISOString().slice(0, 10);
  return start.slice(0, 10) <= t && t <= end.slice(0, 10);
}

// Status given to a product at the moment it is first published.
const initialStatus = (quantity) => (Number(quantity) > 0 ? 'AVAILABLE' : 'UNAVAILABLE');

module.exports = { isInSeason, initialStatus };
