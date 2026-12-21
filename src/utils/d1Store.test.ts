import test from 'node:test';
import assert from 'node:assert/strict';
import { LocalSqliteD1Client } from '../server/db';
import { D1Store, ForbiddenStoreError } from '../server/d1Store';
import { createDemoScrewOutProject } from '../data/presets';
import { WELCOME_CREDIT_CENTS } from './mcpKeyStore';

const TEST_ENC_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef';

function setupStore() {
  const db = new LocalSqliteD1Client(':memory:');
  const store = new D1Store(db, TEST_ENC_SECRET);
  return { db, store };
}

test('D1Store grants welcome credits and enforces atomic chargeCredits and refundCredits with concurrency safety', async (t) => {
  const { db, store } = setupStore();
  t.after(() => db.close());

  const user = await store.upsertUserFromEmail('maker@example.com', 'Maker');
  assert.equal(user.grantedCents, WELCOME_CREDIT_CENTS);
  assert.equal(user.balanceCents, 75);
  assert.equal(user.spentCents, 0);

  const txsInitial = await store.getRecentTransactions(user.id);
  assert.equal(txsInitial.length, 1);
  assert.equal(txsInitial[0].action, 'welcome_bonus');
  assert.equal(txsInitial[0].costCents, -75);

  // Charge 30 credits -> succeeds (remaining 45)
  const firstCharge = await store.chargeCredits({
    userId: user.id,
    action: 'remake_visual_2k_pair',
    costCents: 30,
  });
  assert.equal(firstCharge.ok, true);
  assert.equal(firstCharge.balanceCents, 45);
  assert.equal(firstCharge.spentCents, 30);

  // Attempt to charge 120 credits -> fails atomically, balance stays 45, no tx row inserted
  const failCharge = await store.chargeCredits({
    userId: user.id,
    action: 'preview_video_720p',
    costCents: 120,
  });
  assert.equal(failCharge.ok, false);
  assert.equal(failCharge.insufficientBalance, true);
  assert.equal(failCharge.balanceCents, 45);

  const afterFail = await store.getUserById(user.id);
  assert.equal(afterFail?.balanceCents, 45);
  assert.equal(afterFail?.spentCents, 30);
  const txsAfterFail = await store.getRecentTransactions(user.id);
  assert.equal(txsAfterFail.length, 2);

  // Concurrent charges: 45 remaining, 3 concurrent 20-credit calls -> at most 2 succeed, balance >= 0
  const results = await Promise.all([
    store.chargeCredits({ userId: user.id, action: 'c1', costCents: 20 }),
    store.chargeCredits({ userId: user.id, action: 'c2', costCents: 20 }),
    store.chargeCredits({ userId: user.id, action: 'c3', costCents: 20 }),
  ]);
  const okCount = results.filter((r) => r.ok).length;
  const failCount = results.filter((r) => !r.ok && r.insufficientBalance).length;
  assert.equal(okCount, 2);
  assert.equal(failCount, 1);

  const finalUser = await store.getUserById(user.id);
  assert.equal(finalUser?.balanceCents, 5);
  assert.equal(finalUser?.spentCents, 70);

  // Atomic refund restores balance and reduces spentCents
  const refunded = await store.refundCredits({
    userId: user.id,
    action: 'c1',
    refundCents: 20,
  });
  assert.equal(refunded.ok, true);
  assert.equal(refunded.balanceCents, 25);
  assert.equal(refunded.spentCents, 50);
});

test('D1Store issues encrypted MCP keys, verifies, and rotates without altering balance', async (t) => {
  const { db, store } = setupStore();
  t.after(() => db.close());

  const user = await store.upsertUserFromEmail('keys@example.com');
  await store.chargeCredits({ userId: user.id, action: 'remake_visual', costCents: 15 });

  const k1 = await store.issueOrGetMcpKey(user.id, user.email, user.displayName);
  assert.match(k1.key, /^lc_live_[a-f0-9]{48}$/);
  assert.equal(k1.balanceCents, 60);

  // Re-issuing returns the exact same decrypted key
  const k1Again = await store.issueOrGetMcpKey(user.id);
  assert.equal(k1Again.key, k1.key);

  const verified1 = await store.verifyAndTouchMcpKey(k1.key);
  assert.ok(verified1);
  assert.equal(verified1.callCount, 1);
  assert.equal(verified1.balanceCents, 60);

  // Rotate revokes k1 and preserves balance (60)
  const k2 = await store.rotateMcpKey(user.id);
  assert.notEqual(k2.key, k1.key);
  assert.equal(k2.balanceCents, 60);
  assert.equal(await store.verifyAndTouchMcpKey(k1.key), null);
  assert.ok(await store.verifyAndTouchMcpKey(k2.key));
});

test('D1Store topUpCredits is strictly idempotent and rolls back duplicate idempotencyKey', async (t) => {
  const { db, store } = setupStore();
  t.after(() => db.close());

  const user = await store.upsertUserFromEmail('billing@example.com');
  const first = await store.topUpCredits({
    ownerId: user.id,
    addCents: 600,
    provider: 'creem',
    skuId: 'pack_10',
    idempotencyKey: 'evt_12345',
  });
  assert.equal(first.ok, true);
  assert.equal(first.duplicate, false);
  assert.equal(first.balanceCents, 675);
  assert.equal(first.grantedCents, 675);

  const dup = await store.topUpCredits({
    ownerId: user.id,
    addCents: 600,
    provider: 'creem',
    skuId: 'pack_10',
    idempotencyKey: 'evt_12345',
  });
  assert.equal(dup.ok, true);
  assert.equal(dup.duplicate, true);
  assert.equal(dup.balanceCents, 675);
  assert.equal(dup.grantedCents, 675);

  const txs = await store.getRecentTransactions(user.id);
  assert.equal(txs.length, 2); // welcome_bonus + 1 topup
});

test('D1Store projects/templates CRUD enforces ownership and preserves is_published_mcp', async (t) => {
  const { db, store } = setupStore();
  t.after(() => db.close());

  const alice = await store.upsertUserFromEmail('alice@example.com');
  const bob = await store.upsertUserFromEmail('bob@example.com');

  const demo = createDemoScrewOutProject(alice.id);
  demo.id = 'proj-alice-1';
  demo.mcpPackageId = 'pkg-alice-1';
  demo.apple.iconUrl = 'data:image/png;base64,AAAA'; // should be stripped on save

  const published = await store.publishMcpProject(demo, alice.id);
  assert.equal(published.packageId, 'pkg-alice-1');

  const fetchedPub = await store.getPublishedMcpProject('pkg-alice-1');
  assert.ok(fetchedPub);
  assert.equal(fetchedPub.apple.iconUrl, '');

  // Normal workspace save MUST preserve is_published_mcp = 1
  demo.name = 'Updated Alice Game';
  await store.upsertProject(demo, alice.id);
  const stillPublished = await store.getPublishedMcpProject('pkg-alice-1');
  assert.ok(stillPublished);
  assert.equal(stillPublished.name, 'Updated Alice Game');

  // Bob cannot overwrite Alice's project ID
  await assert.rejects(
    () => store.upsertProject(demo, bob.id),
    ForbiddenStoreError
  );

  // List & delete
  const aliceProjects = await store.listProjectsByOwner(alice.id);
  assert.equal(aliceProjects.length, 1);
  assert.equal(await store.deleteProject('proj-alice-1', bob.id), false);
  assert.equal(await store.deleteProject('proj-alice-1', alice.id), true);
  assert.equal((await store.listProjectsByOwner(alice.id)).length, 0);

  // Templates CRUD
  await store.upsertTemplate(
    {
      id: 'tpl-alice-1',
      name: 'My Template',
      sourceAppName: 'Ref App',
      category: 'Custom',
      track: 'app_editorial',
      palette: ['#111111', '#222222'],
      typographyStyle: 'Sans',
      layoutNotes: 'Clean',
      promptRecipe: 'Studio light',
      previewUrl: '/generated/ref_1.png',
      isCustom: true,
    },
    alice.id
  );
  const tpls = await store.listTemplatesByOwner(alice.id);
  assert.equal(tpls.length, 1);
  assert.equal(tpls[0].name, 'My Template');
  assert.equal(await store.deleteTemplate('tpl-alice-1', alice.id), true);
});
