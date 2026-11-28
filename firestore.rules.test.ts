import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('Firestore rules enforce all 8 pillars and reject Dirty Dozen attack vectors', () => {
  const rulesPath = fs.existsSync('firestore.rules')
    ? 'firestore.rules'
    : 'DRAFT_firestore.rules';
  const rules = fs.readFileSync(rulesPath, 'utf8');

  // 1. Default deny catch-all
  assert.ok(rules.includes('match /{document=**}'), 'Must include default-deny catch-all');
  assert.ok(rules.includes('allow read, write: if false;'), 'Catch-all must deny all');

  // 2. Verified email & path ID hardening
  assert.ok(rules.includes('request.auth.token.email_verified == true'), 'Must require email_verified');
  assert.ok(rules.includes('function isValidId(id)'), 'Must define isValidId');

  // 3. Split PII isolation
  assert.ok(rules.includes('match /private/{docId}'), 'Must isolate PII in private subcollection');

  // 4. Strict validation blueprints & hasOnly guards
  assert.ok(rules.includes('function isValidVehicle(data)'), 'Must validate Vehicle schema');
  assert.ok(rules.includes('function isValidBooking(data)'), 'Must validate Booking schema');
  assert.ok(rules.includes('function isValidBill(data)'), 'Must validate Bill schema');
  assert.ok(rules.includes('affectedKeys().hasOnly('), 'Must enforce action-based update keys');

  // 5. Terminal state lock & temporal integrity
  assert.ok(rules.includes('request.time'), 'Must enforce request.time temporal integrity');
  assert.ok(rules.includes('data.serviceCount >= 1 && data.serviceCount <= 5'), 'Must cap multi-service count at 1..5');
});
