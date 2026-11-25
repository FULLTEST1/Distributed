'use strict';
/**
 * handlers.js - the business logic behind every BPMN service task.
 *
 * HOW CAMUNDA 8 SERVICE TASKS WORK
 *   A service task in the BPMN carries a "job type" (zeebe:taskDefinition type="...").
 *   When the process reaches that task, the engine creates a JOB of that type and waits.
 *   A worker (workers.js) polls for jobs, runs the matching handler below, then reports back:
 *     job.complete({vars})  -> task done; vars are merged into the process variables
 *     job.error('CODE')     -> throws a BPMN error; a boundary error event catches it
 *     job.fail({...})       -> technical failure; Zeebe retries, then raises an incident
 *
 * Each key below equals a job type used in processes/*.bpmn
 * (test/handlers.test.js checks the two stay in sync).
 *
 * This file has NO dependency on the Camunda SDK, so it can be tested with fake jobs.
 */
const { validateListing } = require('./validation');
const { isInSeason, initialStatus } = require('./inventory');
const store = require('./product-store');

// Read at call time so tests (and .env changes) can redirect it.
const certUrl = () => process.env.CERT_SERVICE_URL || 'http://localhost:4010/verify';

const handlers = {
  /**
   * Job type "validate-listing"  (product-listing.bpmn, service task "Validate listing")
   * Reads the listing variables, applies the rules in validation.js and returns:
   *   isValid, validationErrors[], validationMessage (shown to the producer in the form),
   *   organicClaimed (normalised to a real boolean so BPMN conditions never hit "missing variable"),
   *   verificationAttempts reset to 0 (the retry counter used later in the process).
   */
  'validate-listing': async (job) => {
    const v = job.variables;
    const errors = validateListing(v);
    return job.complete({
      isValid: errors.length === 0,
      validationErrors: errors,
      validationMessage: errors.join('; '),
      organicClaimed: v.organicClaimed === true,
      verificationAttempts: 0,
    });
  },

  /**
   * Job type "verify-organic-certificate"  (service task "Verify organic certificate")
   * Calls the external (mock) certification service.
   *   - service answers valid      -> organicVerified = true
   *   - service answers not valid  -> organicVerified = false + a message for the producer
   *   - timeout / network / 5xx    -> BPMN error VERIFICATION_UNAVAILABLE. The error boundary
   *                                   event on the task catches it and starts the retry loop.
   */
  'verify-organic-certificate': async (job) => {
    try {
      const res = await fetch(certUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ certificateNumber: job.variables.certificateNumber }),
        signal: AbortSignal.timeout(3000), // a hung service must not block the process
      });
      if (res.status >= 500) throw new Error(`HTTP ${res.status}`);
      const body = await res.json();
      if (body.valid) {
        return job.complete({ organicVerified: true, verificationMessage: 'Certificate verified' });
      }
      return job.complete({
        organicVerified: false,
        verificationMessage: body.reason || 'Certificate rejected',
        // Shown at the top of the correction form (listing-form) when the flow loops back.
        validationMessage: `Organic certificate rejected: ${body.reason || 'unknown reason'}. ` +
          'Correct the certificate number or untick the organic option.',
      });
    } catch (err) {
      console.warn(`[verify] service unavailable: ${err.message}`);
      return job.error('VERIFICATION_UNAVAILABLE');
    }
  },

  /**
   * Job type "publish-product"  (service task "Publish product")
   * Stores the product so customers can see it. The organic badge is only granted if the
   * producer claimed it AND it was verified (automatically or by an admin in the manual task).
   * Returns productId / productStatus / organicCertified for later steps.
   */
  'publish-product': async (job) => {
    const v = job.variables;
    const product = store.createProduct({
      name: v.productName,
      description: v.description,
      category: v.category,
      price: Number(v.price),
      quantity: Number(v.quantity),
      availabilityStart: v.availabilityStart,
      availabilityEnd: v.availabilityEnd,
      farmOrigin: v.farmOrigin,
      harvestDate: v.harvestDate || null,
      allergens: v.allergens || '',
      bestBefore: v.bestBefore || null,
      organicCertified: v.organicClaimed === true && v.organicVerified === true,
      status: initialStatus(v.quantity),
    });
    console.log(`[publish] ${product.id} "${product.name}" is ${product.status}`);
    return job.complete({
      productId: product.id,
      productStatus: product.status,
      organicCertified: product.organicCertified,
    });
  },

  /**
   * Job type "notify-producer"  (service task "Notify producer")
   * Stand-in for an email/SMS gateway: it logs the message. Replace the console.log with a
   * real mailer when the Task 2 product needs one.
   */
  'notify-producer': async (job) => {
    const v = job.variables;
    console.log(`[notify] Producer: "${v.productName}" is now published as ${v.productId} ` +
      `(${v.productStatus}, organic badge: ${v.organicCertified ? 'yes' : 'no'}).`);
    return job.complete();
  },

  /**
   * Job type "update-stock"  (inventory-update.bpmn, service task "Update stock and availability")
   * Applies the new quantity (always an ABSOLUTE number) and any new availability dates, then
   * returns the facts the gateways need: quantity, inSeason, currentStatus.
   * Unknown productId -> job.fail with retries 0, which raises an incident in Camunda Operate.
   */
  'update-stock': async (job) => {
    const v = job.variables;
    if (!store.getProduct(v.productId)) {
      return job.fail({ errorMessage: `Product ${v.productId} not found`, retries: 0 });
    }
    const patch = {};
    if (v.quantity !== undefined && v.quantity !== null && v.quantity !== '') {
      patch.quantity = Number(v.quantity);
    }
    if (v.availabilityStart) patch.availabilityStart = v.availabilityStart;
    if (v.availabilityEnd) patch.availabilityEnd = v.availabilityEnd;

    const p = store.updateProduct(v.productId, patch);
    return job.complete({
      quantity: p.quantity,
      inSeason: isInSeason(p.availabilityStart, p.availabilityEnd),
      currentStatus: p.status,
      productName: p.name,
    });
  },

  /**
   * Job type "set-product-status"  (two service tasks in inventory-update.bpmn)
   * One handler, two meanings: the target status comes from a TASK HEADER in the BPMN
   * (header "status" = UNAVAILABLE or AVAILABLE), so the model says what each task does.
   */
  'set-product-status': async (job) => {
    const status = job.customHeaders.status;
    store.updateProduct(job.variables.productId, { status });
    console.log(`[inventory] ${job.variables.productId} -> ${status}`);
    return job.complete({ productStatus: status });
  },
};

module.exports = { handlers };
