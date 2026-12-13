'use strict';

// QA-only runtime evidence runner. Uses only fetch and Node built-ins; no app code is modified.
// Required environment: QA_ADMIN_PASSWORD, QA_MANAGER_PASSWORD, QA_AUDITOR_PASSWORD,
// QA_MEMBER_PASSWORD, QA_JWT_SECRET. Seed identities are the test accounts from backend/seed.js.

const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');

const base = process.env.QA_BASE_URL || 'http://127.0.0.1:3001';
const secret = process.env.QA_JWT_SECRET;
const accounts = [
  ['admin', '20235410@sis.hust.edu.vn', process.env.QA_ADMIN_PASSWORD],
  ['manager', 'user.manager@example.com', process.env.QA_MANAGER_PASSWORD],
  ['auditor', 'auditor@example.com', process.env.QA_AUDITOR_PASSWORD],
  ['member', 'member@example.com', process.env.QA_MEMBER_PASSWORD],
];

for (const [name, , password] of accounts) {
  if (!password) throw new Error(`Missing test-only QA password for ${name}.`);
}
if (!secret) throw new Error('Missing test-only QA JWT secret.');

function safeBody(body) {
  if (!body || typeof body !== 'object') return body;
  if (body.error) {
    return {
      error: {
        code: body.error.code,
        details: Array.isArray(body.error.details)
          ? body.error.details.map(({ field, issue }) => ({ field, issue }))
          : [],
      },
    };
  }
  if (typeof body.accessToken === 'string') {
    return { tokenType: body.tokenType, expiresIn: body.expiresIn, accessToken: '[REDACTED]' };
  }
  if (Array.isArray(body.data)) {
    return {
      data: body.data.map((row) => ({ id: '[REDACTED]', code: row.code, name: row.name })),
      meta: body.meta,
    };
  }
  if (typeof body.id === 'string' && Array.isArray(body.permissions)) {
    return { id: '[REDACTED]', permissions: body.permissions };
  }
  return body;
}

const records = [];
async function request(id, method, path, { token, body, raw, expectedStatus, expectedCode, check } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined || raw !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let json;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
  const ok = response.status === expectedStatus
    && (expectedCode === undefined || json?.error?.code === expectedCode)
    && (check ? check(json, response) : true);
  records.push({
    id,
    result: ok ? 'PASS' : 'FAIL',
    request: { method, path, body: body === undefined ? raw === undefined ? undefined : '[malformed JSON payload]' : '[request fields redacted]' },
    response: { status: response.status, body: safeBody(json) },
  });
  assert.ok(ok, `${id}: unexpected response (HTTP ${response.status}, code ${json?.error?.code || 'none'})`);
  return { status: response.status, json, text, headers: response.headers };
}

async function login([, email, password], grantType = 'password') {
  const body = { email, password };
  if (grantType !== undefined) body.grantType = grantType;
  return request(`login:${grantType ?? 'missing'}`, 'POST', '/api/v1/auth/tokens', {
    body,
    expectedStatus: 200,
    check: (json) => typeof json?.accessToken === 'string' && json.tokenType === 'Bearer',
  });
}

function jwtWith(payload) {
  const enc = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const header = enc({ alg: 'HS256', typ: 'JWT' });
  const claims = enc(payload);
  const unsigned = `${header}.${claims}`;
  return `${unsigned}.${createHmac('sha256', secret).update(unsigned).digest('base64url')}`;
}

(async () => {
  try {
    await request('startup-health', 'GET', '/health', {
      expectedStatus: 200,
      check: (json) => json?.status === 'ok',
    });

    const missing = await request('grantType-missing', 'POST', '/api/v1/auth/tokens', {
      body: { email: accounts[0][1], password: accounts[0][2] },
      expectedStatus: 400,
      expectedCode: 'VALIDATION_ERROR',
      check: (json) => json.error.details.some((d) => d.field === 'grantType' && d.issue === 'REQUIRED'),
    });
    const wrongGrant = await request('grantType-unsupported', 'POST', '/api/v1/auth/tokens', {
      body: { email: accounts[0][1], password: accounts[0][2], grantType: 'refresh_token' },
      expectedStatus: 400,
      expectedCode: 'VALIDATION_ERROR',
      check: (json) => json.error.details.some((d) => d.field === 'grantType' && d.issue === 'INVALID_VALUE'),
    });
    const [adminLogin, managerLogin, auditorLogin, memberLogin] = await Promise.all(accounts.map((a) => login(a)));
    const admin = adminLogin.json.accessToken;
    const manager = managerLogin.json.accessToken;
    const auditor = auditorLogin.json.accessToken;
    const member = memberLogin.json.accessToken;

    const me = await request('admin-identity-for-expired-token', 'GET', '/api/v1/me', {
      token: admin,
      expectedStatus: 200,
      check: (json) => typeof json?.id === 'string',
    });
    const expired = jwtWith({ sub: me.json.id, iat: Math.floor(Date.now() / 1000) - 120, exp: Math.floor(Date.now() / 1000) - 60 });
    await request('auth-no-token', 'GET', '/api/v1/users', { expectedStatus: 401, expectedCode: 'UNAUTHENTICATED' });
    await request('auth-invalid-token', 'GET', '/api/v1/users', { token: 'not.a.jwt', expectedStatus: 401, expectedCode: 'INVALID_TOKEN' });
    await request('auth-expired-token', 'GET', '/api/v1/users', { token: expired, expectedStatus: 401, expectedCode: 'TOKEN_EXPIRED' });

    await request('T08-weak-password', 'POST', '/api/v1/users', {
      token: manager,
      body: { email: `qa-weak-${Date.now()}@example.test`, fullName: 'QA Weak Password', password: 'weakpass' },
      expectedStatus: 400,
      expectedCode: 'VALIDATION_ERROR',
      check: (json) => json.error.details.some((d) => d.field === 'password' && d.issue === 'WEAK_PASSWORD'),
    });
    await request('T24-API-malformed-json', 'POST', '/api/v1/auth/tokens', {
      raw: '{"email": ',
      expectedStatus: 400,
      expectedCode: 'MALFORMED_JSON',
    });

    const defaultRoles = await request('roles-default-name-sort', 'GET', '/api/v1/roles?limit=100', {
      token: admin,
      expectedStatus: 200,
      check: (json) => Array.isArray(json?.data) && json.data.length > 0,
    });
    const byName = await request('roles-explicit-name-sort', 'GET', '/api/v1/roles?sort=name&limit=100', {
      token: admin,
      expectedStatus: 200,
      check: (json) => JSON.stringify(json.data.map((r) => r.name)) === JSON.stringify(defaultRoles.json.data.map((r) => r.name)),
    });
    await request('roles-search', 'GET', '/api/v1/roles?q=user-man&limit=100', {
      token: admin,
      expectedStatus: 200,
      check: (json) => json.data.length === 1 && json.data[0].code === 'user-manager',
    });
    await request('roles-invalid-sort', 'GET', '/api/v1/roles?sort=isSystem', {
      token: admin,
      expectedStatus: 400,
      expectedCode: 'INVALID_QUERY_PARAMETER',
    });

    await request('RBAC-admin-users-read', 'GET', '/api/v1/users?limit=1', { token: admin, expectedStatus: 200 });
    await request('RBAC-manager-users-read', 'GET', '/api/v1/users?limit=1', { token: manager, expectedStatus: 200 });
    await request('RBAC-auditor-users-read', 'GET', '/api/v1/users?limit=1', { token: auditor, expectedStatus: 200 });
    await request('RBAC-member-denied', 'GET', '/api/v1/users', { token: member, expectedStatus: 403, expectedCode: 'FORBIDDEN' });
    await request('RBAC-auditor-cannot-create', 'POST', '/api/v1/users', {
      token: auditor,
      body: { email: `qa-denied-${Date.now()}@example.test`, fullName: 'QA Denied', password: 'Strong-QA-Password!23' },
      expectedStatus: 403,
      expectedCode: 'FORBIDDEN',
    });
    const targetList = await request('N1-find-super-admin-target', 'GET', '/api/v1/users?q=qa-target-n1%40example.test&limit=100', {
      token: admin,
      expectedStatus: 200,
      check: (json) => json.data.filter((row) => row.email === 'qa-target-n1@example.test').length === 1,
    });
    const targetId = targetList.json.data.find((row) => row.email === 'qa-target-n1@example.test').id;
    await request('N1-manager-has-users-update-but-cannot-edit-higher-tier', 'PATCH', `/api/v1/users/${targetId}`, {
      token: manager,
      body: { fullName: 'QA Super Admin N1 Updated' },
      expectedStatus: 403,
      expectedCode: 'PRIVILEGE_ESCALATION',
    });
    await request('N1-auditor-without-users-update-is-denied', 'PATCH', `/api/v1/users/${targetId}`, {
      token: auditor,
      body: { fullName: 'QA Super Admin N1 Must Stay' },
      expectedStatus: 403,
      expectedCode: 'FORBIDDEN',
    });
    await request('N1-verify-target-state-unchanged', 'GET', `/api/v1/users/${targetId}`, {
      token: admin,
      expectedStatus: 200,
      check: (json) => json.fullName === 'QA Super Admin N1' && json.status === 'active',
    });

    // Keep test-runner response display useful while never emitting credentials or bearer tokens.
    void missing;
    void wrongGrant;
    void byName;
    console.log(JSON.stringify({ base, total: records.length, passed: records.filter((r) => r.result === 'PASS').length, failed: records.filter((r) => r.result === 'FAIL').length, records }, null, 2));
  } catch (err) {
    console.log(JSON.stringify({ total: records.length, passed: records.filter((r) => r.result === 'PASS').length, failed: records.filter((r) => r.result === 'FAIL').length, records, failure: err.message }, null, 2));
    process.exitCode = 1;
  }
})();
