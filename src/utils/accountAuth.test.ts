import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { requireAccount } from './accountAuth';

test('account routes bind identity to the verified user and fail closed', async (t) => {
  const app = express();
  app.use(express.json());
  app.use(
    requireAccount(async (token) => {
      if (token !== 'test') throw new Error('invalid');
      return { uid: 'alice', email_verified: true, email: 'alice@example.com' };
    })
  );
  app.all('/account', (req, res) => res.json(req.body || {}));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => {
    server.close();
  });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const url = 'http://127.0.0.1:' + address.port + '/account';
  assert.equal((await fetch(url)).status, 401);
  assert.equal((await fetch(url, { headers: { Authorization: 'Bearer invalid' } })).status, 401);
  const headers = { Authorization: 'Bearer test', 'Content-Type': 'application/json' };
  assert.equal((await fetch(url + '?ownerId=bob', { headers })).status, 403);
  const request = (ownerId: string) =>
    fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ownerId, ownerEmail: 'other@example.com' }),
    });
  assert.equal((await request('bob')).status, 403);
  const response = await request('alice');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('Cache-Control')!, /no-store/);
  assert.equal((await response.json()).ownerEmail, 'alice@example.com');
});
