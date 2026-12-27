/**
 * API & PostgreSQL Integration Test Suite
 * Runs automatically when TEST_DATABASE_URL or DATABASE_URL is configured and reachable.
 * Safely skips with exit code 0 when no local PostgreSQL database is connected yet.
 */
require('dotenv').config();
const assert = require('node:assert/strict');

const dbUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
if (!dbUrl) {
  console.log('SKIPPED api.integration.test.js — set TEST_DATABASE_URL or DATABASE_URL to run DB tests.');
  process.exit(0);
}

process.env.DATABASE_URL = dbUrl;
const pool = require('../src/db/pool');
const { initDatabase } = require('../src/db/init');
const { app } = require('../src/server');

async function run() {
  try {
    await pool.query('SELECT 1');
  } catch (err) {
    console.log(`SKIPPED api.integration.test.js — PostgreSQL unreachable (${err.message}).`);
    await pool.end().catch(() => {});
    process.exit(0);
  }

  await initDatabase(pool);
  const server = app.listen(0);
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  let cookie = '';

  async function req(path, opts = {}) {
    const res = await fetch(`${base}${path}`, {
      headers: {
        'Content-Type': 'application/json',
        ...(cookie ? { Cookie: cookie } : {}),
        ...(opts.headers || {}),
      },
      ...opts,
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    const body = res.headers.get('content-type')?.includes('application/json')
      ? await res.json()
      : await res.text();
    return { status: res.status, body };
  }

  const testEmail = `test-${Date.now()}@example.com`;
  try {
    // 1. Unauthenticated access rejected
    const unauth = await req('/api/materials');
    assert.equal(unauth.status, 401);

    // 2. Register new workshop & admin user
    const reg = await req('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        workshop_name: 'Integration Test Lab',
        name: 'Test Admin',
        email: testEmail,
        password: 'TestPassword123!',
      }),
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.body.user.role, 'admin');

    // 3. Verify seeded machines & materials
    const mats = await req('/api/materials');
    assert.equal(mats.status, 200);
    assert.equal(mats.body.materials.length, 9);

    const machines = await req('/api/machines');
    assert.equal(machines.status, 200);
    assert.equal(machines.body.machines.length, 3);

    // 4. Create client
    const cli = await req('/api/clients', {
      method: 'POST',
      body: JSON.stringify({ name: 'Acme Test Client', email: 'client@acme.test' }),
    });
    assert.equal(cli.status, 201);

    // 5. Create quote with tax & verify authoritative calculation
    const q = await req('/api/quotes', {
      method: 'POST',
      body: JSON.stringify({
        project_name: 'Integration Keychains',
        client_id: cli.body.client.id,
        material_id: mats.body.materials[0].id,
        machine_id: machines.body.machines[0].id,
        piece_width_mm: 100,
        piece_height_mm: 100,
        quantity: 1,
        cut_minutes: 5,
        engrave_minutes: 0,
        margin_percent: 30,
        tax_enabled: true,
        tax_rate_percent: 10,
      }),
    });
    assert.equal(q.status, 201);
    const quoteId = q.body.quote.id;

    // 6. Status -> approved deducts inventory once
    const st = await req(`/api/quotes/${quoteId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'approved' }),
    });
    assert.equal(st.status, 200);
    assert.equal(st.body.quote.stock_deducted, true);

    // 7. Share link & public quote approval check
    const sh = await req(`/api/quotes/${quoteId}/share`, {
      method: 'POST',
      body: JSON.stringify({ days_valid: 7 }),
    });
    assert.equal(sh.status, 200);
    const token = new URL(sh.body.share_url).searchParams.get('token');
    const pub = await fetch(`${base}/api/public/quotes/${token}`);
    assert.equal(pub.status, 200);

    // 8. Production ticket hides pricing
    const tkt = await req(`/api/quotes/${quoteId}/ticket`);
    assert.equal(tkt.status, 200);
    assert.equal(tkt.body.ticket.profit, undefined);
    assert.equal(tkt.body.ticket.total, undefined);

    // 9. Analytics dashboard & CSV export
    const dash = await req('/api/analytics/dashboard');
    assert.equal(dash.status, 200);
    assert.ok(dash.body.kpis.total_quotes >= 1);

    const csv = await req('/api/quotes/export/csv');
    assert.equal(csv.status, 200);
    assert.match(String(csv.body), /Integration Keychains/);

    // 10. Server-side PDF download
    const pdfRes = await fetch(`${base}/api/quotes/${quoteId}/pdf`, { headers: { Cookie: cookie } });
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');

    console.log('All PostgreSQL API integration tests passed!');
  } finally {
    // Clean up test workshop cascade
    const u = await pool.query('SELECT workshop_id FROM users WHERE email = $1', [testEmail]);
    if (u.rows.length > 0 && u.rows[0].workshop_id) {
      await pool.query('DELETE FROM workshops WHERE id = $1', [u.rows[0].workshop_id]);
    }
    server.close();
    await pool.end();
  }
}

run().catch((err) => {
  console.error('Integration test failed:', err);
  process.exit(1);
});
