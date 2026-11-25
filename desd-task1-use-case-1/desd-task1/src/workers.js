'use strict';
/**
 * workers.js - connects the handlers to Camunda. Run with:  npm run workers
 *
 * It opens one gRPC connection to the Zeebe engine and registers one worker per job type.
 * Connection settings come from .env (see .env.example) - the SDK reads them itself.
 *
 * Safety net: if a handler throws unexpectedly, the job is failed with a reason and the
 * remaining retries decrease; when they reach 0 Camunda creates an incident (visible in
 * Operate) instead of the worker crashing.
 */
require('dotenv').config();
const { Camunda8 } = require('@camunda8/sdk');
const { handlers } = require('./handlers');

const zeebe = new Camunda8().getZeebeGrpcApiClient();

for (const [taskType, handler] of Object.entries(handlers)) {
  zeebe.createWorker({
    taskType,
    taskHandler: async (job) => {
      try {
        return await handler(job);
      } catch (err) {
        console.error(`[${taskType}] unexpected error:`, err);
        return job.fail({ errorMessage: String(err.message || err), retries: Math.max((job.retries || 1) - 1, 0) });
      }
    },
  });
  console.log(`Worker registered for job type "${taskType}"`);
}
