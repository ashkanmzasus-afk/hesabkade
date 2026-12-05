const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

const base = String(process.env.TEST_API_URL || 'http://127.0.0.1:3000/api/v1').replace(/\/$/, '');
async function call(path, options) {
  const response = await fetch(base + path, options || {});
  const body = await response.json().catch(() => ({}));
  return { status: response.status, body };
}
async function login(username) {
  const r = await call('/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: 'TestPass123!' })
  });
  assert.equal(r.status, 201, 'login should succeed for provisioned company user');
  assert.ok(r.body.token, 'login response must contain a token');
  return r.body.token;
}
(async () => {
  const tokenA = await login('tenant_a');
  const tokenB = await login('tenant_b');
  const opId = randomUUID();
  const entityId = randomUUID();
  const verify = require('../dist/core/auth').verifyToken(tokenA, process.env.JWT_SECRET);
  console.log('Verified token claims:', verify);
  assert.equal(verify?.role, 'owner', 'JWT must include the provisioned company role');
  const push = await call('/sync/push', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tokenA },
    body: JSON.stringify({ ops: [{
      op_id: opId, device_id: 'device-a', entity: 'products', entity_id: entityId,
      op: 'upsert', base_version: 0, payload: JSON.stringify({ id: entityId, name: 'tenant-a-only' })
    }] })
  });
  console.log('Company A push response:', push.status, push.body);
  assert.equal(push.status, 201, 'company A push should succeed: ' + JSON.stringify(push.body));
  assert.equal(push.body.results?.[0]?.status, 'applied', 'company A operation should be applied');

  const pullA = await call('/sync/pull?since=0', { headers: { authorization: 'Bearer ' + tokenA } });
  const pullB = await call('/sync/pull?since=0', { headers: { authorization: 'Bearer ' + tokenB } });
  assert.equal(pullA.status, 200);
  assert.equal(pullB.status, 200);
  assert.ok(pullA.body.changes.some(x => x.entity_id === entityId), 'company A must read its own record');
  assert.ok(!pullB.body.changes.some(x => x.entity_id === entityId), 'company B must never read company A records');

  const register = await call('/auth/register', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'public-user', password: 'TestPass123!' })
  });
  assert.equal(register.status, 404, 'public registration endpoint must not exist');

  const request = await call('/hosting-requests', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({})
  });
  assert.equal(request.status, 400, 'hosting request must validate required fields before SMTP');
  console.log('PASS: provisioned login, per-company database isolation, no public registration, request validation');
})().catch(error => { console.error(error); process.exit(1); });
