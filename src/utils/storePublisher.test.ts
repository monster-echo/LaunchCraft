import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  createAscJwt,
  createGooglePlayServiceJwt,
  publishToAppStoreConnect,
  publishToGooglePlay,
} from './storePublisher';
import { createDemoScrewOutProject } from '../data/presets';

test('createAscJwt signs a valid 3-part ES256 JWT with Apple audience and <20m expiry', () => {
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const jwt = createAscJwt(
    { issuerId: 'issuer-uuid-123', keyId: 'KEY1234567', privateKeyPem: pem },
    1_700_000_000
  );
  const parts = jwt.split('.');
  assert.equal(parts.length, 3);
  const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf-8')) as {
    alg: string;
    kid: string;
  };
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf-8')) as {
    iss: string;
    aud: string;
    iat: number;
    exp: number;
  };
  assert.equal(header.alg, 'ES256');
  assert.equal(header.kid, 'KEY1234567');
  assert.equal(payload.iss, 'issuer-uuid-123');
  assert.equal(payload.aud, 'appstoreconnect-v1');
  assert.equal(payload.exp - payload.iat, 1140);
});

test('createGooglePlayServiceJwt signs a valid RS256 OAuth2 assertion', () => {
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const jwt = createGooglePlayServiceJwt(
    { clientEmail: 'publisher@proj.iam.gserviceaccount.com', privateKeyPem: pem },
    1_700_000_000
  );
  const parts = jwt.split('.');
  assert.equal(parts.length, 3);
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf-8')) as {
    iss: string;
    scope: string;
  };
  assert.equal(payload.iss, 'publisher@proj.iam.gserviceaccount.com');
  assert.match(payload.scope, /androidpublisher/);
});

test('publishToAppStoreConnect and publishToGooglePlay succeed cleanly in dryRun mode', async () => {
  const project = createDemoScrewOutProject('test');
  const asc = await publishToAppStoreConnect({ project, dryRun: true });
  assert.equal(asc.ok, true);
  assert.equal(asc.dryRun, true);
  assert.equal(asc.store, 'apple');
  assert.ok(asc.screenshotCount >= 1);

  const play = await publishToGooglePlay({ project, dryRun: true });
  assert.equal(play.ok, true);
  assert.equal(play.dryRun, true);
  assert.equal(play.store, 'google_play');
  assert.ok(play.screenshotCount >= 1);
});
