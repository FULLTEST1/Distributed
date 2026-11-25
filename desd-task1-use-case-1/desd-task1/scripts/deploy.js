'use strict';
/**
 * deploy.js - uploads the forms and BPMN models to Camunda.  Run:  npm run deploy
 *
 * Order matters: the forms are deployed FIRST because the BPMN user tasks / start event
 * reference them by id (formId="listing-form" etc.). You can also deploy the same files
 * from Camunda Modeler's "Deploy" button instead of using this script.
 */
require('dotenv').config();
const path = require('node:path');
const { Camunda8 } = require('@camunda8/sdk');

const root = path.join(__dirname, '..');
const forms = ['listing-form', 'manual-verification-form', 'stock-update-form'];
const processes = ['product-listing', 'inventory-update'];

(async () => {
  const zeebe = new Camunda8().getZeebeGrpcApiClient();
  for (const f of forms) {
    await zeebe.deployResource({ formFilename: path.join(root, 'forms', `${f}.form`) });
    console.log(`Deployed form ${f}`);
  }
  for (const p of processes) {
    await zeebe.deployResource({ processFilename: path.join(root, 'processes', `${p}.bpmn`) });
    console.log(`Deployed process ${p}`);
  }
  await zeebe.close();
})().catch((e) => { console.error(e); process.exit(1); });
