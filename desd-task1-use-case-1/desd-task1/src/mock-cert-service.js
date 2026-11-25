'use strict';
/**
 * mock-cert-service.js - simulated EXTERNAL organic-certification service.
 *
 * The case study says the certificate "should be checked using an external or simulated
 * verification service". This is that simulation, so the project runs with no real
 * third party. Start it with:  npm run mock-service   (listens on port 4010).
 *
 * POST /verify  body {"certificateNumber": "..."}
 *   ORG-9999            -> HTTP 503  (simulates an outage; drives the retry/fallback path)
 *   ORG-<4 digits>      -> 200 {valid:true}   (e.g. ORG-1234)
 *   anything else       -> 200 {valid:false}  (certificate rejected)
 * GET /health           -> 200 {status:"ok"}
 */
const http = require('node:http');

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function createServer() {
  return http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/health') return send(res, 200, { status: 'ok' });

    if (req.method === 'POST' && req.url === '/verify') {
      let raw = '';
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        let cert;
        try {
          cert = JSON.parse(raw).certificateNumber;
        } catch {
          return send(res, 400, { error: 'Invalid JSON' });
        }
        if (cert === 'ORG-9999') return send(res, 503, { error: 'Service temporarily unavailable' });
        if (/^ORG-\d{4}$/.test(cert || '')) {
          return send(res, 200, { valid: true, issuer: 'Mock Organic Certification Body' });
        }
        return send(res, 200, { valid: false, reason: 'Certificate number not recognised' });
      });
      return;
    }
    send(res, 404, { error: 'Not found' });
  });
}

// Only listen when run directly (npm run mock-service); tests import createServer instead.
if (require.main === module) {
  const port = Number(process.env.CERT_SERVICE_PORT || 4010);
  createServer().listen(port, () => console.log(`Mock certification service on http://localhost:${port}`));
}

module.exports = { createServer };
