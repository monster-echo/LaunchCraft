import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import {
  McpKeyStore,
  extractBearerOrHeaderKey,
  maskMcpKey,
} from './mcpKeyStore';

test('McpKeyStore issues, verifies, tracks call count, and revokes old key on rotate', () => {
  const tmpFile = path.join(os.tmpdir(), `lc-keys-test-${Date.now()}.json`);
  try {
    const store = new McpKeyStore(tmpFile);
    const issued = store.issueOrGet('uid_user_1', 'dev@example.com', 'Echo');
    assert.ok(issued.key.startsWith('lc_live_'));
    assert.equal(issued.callCount, 0);

    // Calling issueOrGet again returns the same active key
    const same = store.issueOrGet('uid_user_1', 'dev@example.com', 'Echo');
    assert.equal(same.key, issued.key);

    // Verification increments callCount
    const verified = store.verifyAndTouch(issued.key);
    assert.ok(verified);
    assert.equal(verified.callCount, 1);

    // Rotating revokes old key and issues a brand-new key
    const rotated = store.rotate('uid_user_1', 'dev@example.com', 'Echo');
    assert.notEqual(rotated.key, issued.key);
    assert.equal(store.verifyAndTouch(issued.key), null);
    assert.ok(store.verifyAndTouch(rotated.key));
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
});

test('extractBearerOrHeaderKey parses Bearer, X-LaunchCraft-Key, and masks cleanly', () => {
  assert.equal(
    extractBearerOrHeaderKey({ authorization: 'Bearer lc_live_1234567890abcdef' }),
    'lc_live_1234567890abcdef'
  );
  assert.equal(
    extractBearerOrHeaderKey({ 'x-launchcraft-key': 'lc_live_abc' }),
    'lc_live_abc'
  );
  assert.equal(extractBearerOrHeaderKey({}, 'lc_live_query'), 'lc_live_query');
  assert.equal(extractBearerOrHeaderKey({}), null);
  assert.equal(maskMcpKey('lc_live_1234567890abcdef1234'), 'lc_live_1234••••1234');
});
