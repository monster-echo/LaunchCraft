import 'dotenv/config';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import type { ListingProject, StoreTemplate } from '../src/types/storeListing';
import { createDatabaseClient, type DatabaseClient } from '../src/server/db';
import {
  D1Store,
  encryptMcpKey,
  normalizeEmail,
  sanitizeProjectForStorage,
  type UserRecord,
} from '../src/server/d1Store';
import { createR2Storage, type R2Storage } from '../src/server/r2Storage';
import {
  WELCOME_CREDIT_CENTS,
  hashMcpKey,
  type CreditTransaction,
  type McpKeyRecord,
} from '../src/utils/mcpKeyStore';

const DEFAULT_FIRESTORE_BASE =
  'https://firestore.googleapis.com/v1/projects/gen-lang-client-0657249767/databases/ai-studio-c97e7435-6080-4c24-9f39-f41378fe602a/documents';

interface CliOptions {
  dryRun: boolean;
  firestoreJsonPath?: string;
  mcpKeysFilePath?: string;
  generatedDirPath?: string;
  skipFirestore: boolean;
  skipR2: boolean;
  help: boolean;
}

interface FirestoreValue {
  nullValue?: null;
  booleanValue?: boolean;
  integerValue?: string | number;
  doubleValue?: string | number;
  timestampValue?: string;
  stringValue?: string;
  bytesValue?: string;
  referenceValue?: string;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
}

interface FirestoreRestDocument {
  name?: string;
  fields?: Record<string, FirestoreValue>;
  createTime?: string;
  updateTime?: string;
}

interface MigrationCounters {
  usersCreated: number;
  usersUpdated: number;
  usersSkipped: number;
  projectsInserted: number;
  projectsUpdated: number;
  projectsSkipped: number;
  templatesInserted: number;
  templatesUpdated: number;
  templatesSkipped: number;
  mcpKeysInserted: number;
  mcpKeysSkipped: number;
  transactionsInserted: number;
  transactionsSkipped: number;
  r2Uploaded: number;
  r2Skipped: number;
}

function printUsage(): void {
  console.log(`LaunchCraft D1 + R2 Historical Data Migration

Usage:
  npx tsx scripts/migrate-to-d1-r2.ts [options]

Options:
  --dry-run                  Simulate migration without mutating D1 or R2
  --firestore-json <path>    Load Firestore export JSON instead of querying live Firestore REST API
  --mcp-keys-file <path>     Path to historical mcp_keys.json to import
  --generated-dir <path>     Path to generated_assets directory to upload to R2 generated/
  --skip-firestore           Skip Firestore users/projects/templates migration
  --skip-r2                  Skip generated_assets R2 upload
  -h, --help                 Show this help message
`);
}

function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = {
    dryRun: false,
    skipFirestore: false,
    skipR2: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--skip-firestore') {
      opts.skipFirestore = true;
    } else if (arg === '--skip-r2') {
      opts.skipR2 = true;
    } else if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--firestore-json') {
      const val = argv[++i];
      if (!val) throw new Error('Missing value for --firestore-json');
      opts.firestoreJsonPath = val;
    } else if (arg.startsWith('--firestore-json=')) {
      opts.firestoreJsonPath = arg.slice('--firestore-json='.length);
    } else if (arg === '--mcp-keys-file') {
      const val = argv[++i];
      if (!val) throw new Error('Missing value for --mcp-keys-file');
      opts.mcpKeysFilePath = val;
    } else if (arg.startsWith('--mcp-keys-file=')) {
      opts.mcpKeysFilePath = arg.slice('--mcp-keys-file='.length);
    } else if (arg === '--generated-dir') {
      const val = argv[++i];
      if (!val) throw new Error('Missing value for --generated-dir');
      opts.generatedDirPath = val;
    } else if (arg.startsWith('--generated-dir=')) {
      opts.generatedDirPath = arg.slice('--generated-dir='.length);
    } else {
      throw new Error(`Unknown CLI argument: ${arg}`);
    }
  }

  if (!opts.firestoreJsonPath && process.env.FIREBASE_IMPORT_JSON) {
    opts.firestoreJsonPath = process.env.FIREBASE_IMPORT_JSON;
  }
  return opts;
}

function decodeFirestoreValue(val: FirestoreValue | undefined): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return String(val.timestampValue || '');
  if ('stringValue' in val) return String(val.stringValue ?? '');
  if ('bytesValue' in val) return String(val.bytesValue ?? '');
  if ('referenceValue' in val) return String(val.referenceValue ?? '');
  if ('arrayValue' in val) {
    const values = val.arrayValue?.values || [];
    return values.map((item) => decodeFirestoreValue(item));
  }
  if ('mapValue' in val) {
    const fields = val.mapValue?.fields || {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

function decodeFirestoreDoc(raw: unknown, fallbackId?: string): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as FirestoreRestDocument & Record<string, unknown>;
  if (obj.fields && typeof obj.fields === 'object' && !Array.isArray(obj.fields)) {
    const decoded: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj.fields)) {
      decoded[k] = decodeFirestoreValue(v);
    }
    const idFromName =
      typeof obj.name === 'string' && obj.name.includes('/')
        ? obj.name.split('/').pop() || ''
        : '';
    const id = String(decoded.id || decoded.uid || idFromName || fallbackId || '').trim();
    if (id) decoded.id = id;
    if (!decoded.createdAt && obj.createTime) decoded.createdAt = obj.createTime;
    if (!decoded.updatedAt && obj.updateTime) decoded.updatedAt = obj.updateTime;
    return decoded;
  }
  const id = String(obj.id || obj.uid || fallbackId || '').trim();
  return id ? { ...obj, id } : { ...obj };
}

function normalizeCollectionInput(rawCollection: unknown): Record<string, unknown>[] {
  if (!rawCollection) return [];
  if (Array.isArray(rawCollection)) {
    return rawCollection.map((item) => decodeFirestoreDoc(item));
  }
  if (typeof rawCollection === 'object') {
    const rec = rawCollection as { documents?: unknown[] } & Record<string, unknown>;
    if (Array.isArray(rec.documents)) {
      return rec.documents.map((item) => decodeFirestoreDoc(item));
    }
    return Object.entries(rec).map(([docId, value]) => decodeFirestoreDoc(value, docId));
  }
  return [];
}

function getGcloudAccessToken(): string {
  const token = execFileSync('gcloud', ['auth', 'print-access-token'], {
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
  if (!token) {
    throw new Error('gcloud auth print-access-token returned an empty token.');
  }
  return token;
}

async function fetchFirestoreCollection(
  collection: 'users' | 'projects' | 'templates',
  accessToken: string
): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  let pageToken = '';

  do {
    const url = new URL(`${DEFAULT_FIRESTORE_BASE}/${collection}`);
    url.searchParams.set('pageSize', '100');
    if (pageToken) url.searchParams.set('pageToken', pageToken);

    const resp = await fetch(url.toString(), {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    });

    if (!resp.ok) {
      const body = await resp.text().catch(() => '');
      throw new Error(`Firestore GET ${collection} failed (${resp.status}): ${body}`);
    }

    const json = (await resp.json()) as {
      documents?: FirestoreRestDocument[];
      nextPageToken?: string;
    };
    for (const doc of json.documents || []) {
      out.push(decodeFirestoreDoc(doc));
    }
    pageToken = json.nextPageToken || '';
  } while (pageToken);

  return out;
}

async function loadFirestoreExport(options: CliOptions): Promise<{
  users: Record<string, unknown>[];
  projects: Record<string, unknown>[];
  templates: Record<string, unknown>[];
}> {
  if (options.firestoreJsonPath) {
    const resolved = path.resolve(options.firestoreJsonPath);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Firestore JSON file not found: ${resolved}`);
    }
    const raw = JSON.parse(fs.readFileSync(resolved, 'utf-8')) as Record<string, unknown>;
    return {
      users: normalizeCollectionInput(raw.users),
      projects: normalizeCollectionInput(raw.projects),
      templates: normalizeCollectionInput(raw.templates),
    };
  }

  console.log('[migrate] Fetching Firestore collections via gcloud access token...');
  const token = getGcloudAccessToken();
  const [users, projects, templates] = await Promise.all([
    fetchFirestoreCollection('users', token),
    fetchFirestoreCollection('projects', token),
    fetchFirestoreCollection('templates', token),
  ]);
  return { users, projects, templates };
}

function resolveMcpKeyEncSecret(dryRun: boolean): string {
  const fromEnv = String(process.env.MCP_KEY_ENC_SECRET || '').trim();
  if (fromEnv) {
    if (process.env.NODE_ENV === 'production' && fromEnv.length < 32) {
      throw new Error('MCP_KEY_ENC_SECRET must be at least 32 characters in production.');
    }
    return fromEnv;
  }
  if (dryRun) {
    return 'dry-run-placeholder-mcp-key-encryption-secret';
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('MCP_KEY_ENC_SECRET is required when migrating MCP keys in production.');
  }
  console.warn(
    '[migrate] Warning: MCP_KEY_ENC_SECRET is unset; using ephemeral dev secret (set MCP_KEY_ENC_SECRET for production!).'
  );
  return crypto.randomBytes(32).toString('hex');
}

function inferMimeType(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.mp4') return 'video/mp4';
  if (ext === '.json') return 'application/json; charset=utf-8';
  return 'application/octet-stream';
}

function deterministicTxId(
  userId: string,
  tx: CreditTransaction
): string {
  const digest = crypto
    .createHash('sha256')
    .update(`${userId}|${tx.timestampIso}|${tx.action}|${tx.costCents}|${tx.balanceAfterCents}`)
    .digest('hex')
    .slice(0, 24);
  return `mig_tx_${digest}`;
}

async function resolveCanonicalUserId(
  db: DatabaseClient,
  store: D1Store,
  ownerId: string,
  ownerMap: Map<string, string>
): Promise<string> {
  if (ownerMap.has(ownerId)) {
    return ownerMap.get(ownerId)!;
  }
  const existing = await store.getUserById(ownerId);
  if (existing) {
    ownerMap.set(ownerId, existing.id);
    return existing.id;
  }
  return ownerId;
}

async function migrateFirestoreUsers(
  db: DatabaseClient,
  store: D1Store,
  rawUsers: Record<string, unknown>[],
  dryRun: boolean,
  counters: MigrationCounters,
  ownerMap: Map<string, string>
): Promise<void> {
  const nowIso = new Date().toISOString();

  for (const raw of rawUsers) {
    const firebaseUid = String(raw.uid || raw.id || '').trim();
    if (!firebaseUid) {
      console.warn('[migrate] Skipping Firestore user with empty uid/id');
      continue;
    }

    const email = String(raw.email || `${firebaseUid}@launchcraft.local`).trim().slice(0, 254);
    const emailNorm = normalizeEmail(email);
    const displayName = String(
      raw.displayName || email.split('@')[0] || 'LaunchCraft Maker'
    )
      .trim()
      .slice(0, 120);
    const photoURL = String(raw.photoURL || '').trim().slice(0, 500);
    const defaultDeveloperName = String(raw.defaultDeveloperName || displayName).slice(0, 120);
    const defaultSupportEmail = String(raw.defaultSupportEmail || email).slice(0, 254);
    const defaultMarketingUrl = String(raw.defaultMarketingUrl || '').slice(0, 500);
    const defaultPrivacyUrl = String(raw.defaultPrivacyUrl || '').slice(0, 500);
    const createdAt = String(raw.createdAt || nowIso);
    const updatedAt = String(raw.updatedAt || createdAt);

    const byId = await store.getUserById(firebaseUid);
    const byEmail = byId ? null : await store.getUserByEmail(emailNorm);
    const existing: UserRecord | null = byId || byEmail;

    if (!existing) {
      ownerMap.set(firebaseUid, firebaseUid);
      counters.usersCreated += 1;
      if (dryRun) {
        console.log(`[dry-run] Would insert user ${firebaseUid} (${email})`);
        continue;
      }

      const welcomeTxId = `mig_welcome_${firebaseUid}`;
      await db.batch([
        {
          sql: `INSERT INTO users (
            id, email, email_normalized, email_verified, display_name, photo_url,
            google_sub, firebase_uid, default_developer_name, default_support_email,
            default_marketing_url, default_privacy_url,
            granted_cents, balance_cents, spent_cents, created_at, updated_at
          ) VALUES (?1, ?2, ?3, 1, ?4, ?5, NULL, ?6, ?7, ?8, ?9, ?10, ?11, ?11, 0, ?12, ?13);`,
          params: [
            firebaseUid,
            email,
            emailNorm,
            displayName,
            photoURL,
            firebaseUid,
            defaultDeveloperName,
            defaultSupportEmail,
            defaultMarketingUrl,
            defaultPrivacyUrl,
            WELCOME_CREDIT_CENTS,
            createdAt,
            updatedAt,
          ],
        },
        {
          sql: `INSERT INTO credit_transactions (
            id, user_id, mcp_key_id, action, cost_cents, balance_after_cents, created_at
          ) VALUES (?1, ?2, NULL, 'welcome_bonus', ?3, ?4, ?5);`,
          params: [welcomeTxId, firebaseUid, -WELCOME_CREDIT_CENTS, WELCOME_CREDIT_CENTS, createdAt],
        },
      ]);
      console.log(`[migrate] Inserted user ${firebaseUid} (${email})`);
      continue;
    }

    ownerMap.set(firebaseUid, existing.id);

    const needsProfileUpdate =
      existing.firebaseUid !== firebaseUid ||
      (!existing.displayName && displayName) ||
      (!existing.photoURL && photoURL) ||
      (!existing.defaultDeveloperName && defaultDeveloperName) ||
      (!existing.defaultSupportEmail && defaultSupportEmail) ||
      (!existing.defaultMarketingUrl && defaultMarketingUrl) ||
      (!existing.defaultPrivacyUrl && defaultPrivacyUrl);

    if (!needsProfileUpdate) {
      counters.usersSkipped += 1;
      console.log(`[migrate] Skipped existing user ${existing.id} (${existing.email})`);
      continue;
    }

    counters.usersUpdated += 1;
    if (dryRun) {
      console.log(`[dry-run] Would update profile/firebase_uid for user ${existing.id} (${existing.email})`);
      continue;
    }

    await db.run(
      `UPDATE users
       SET firebase_uid = COALESCE(firebase_uid, ?1),
           display_name = CASE WHEN display_name = '' THEN ?2 ELSE display_name END,
           photo_url = CASE WHEN photo_url = '' THEN ?3 ELSE photo_url END,
           default_developer_name = CASE WHEN default_developer_name = '' THEN ?4 ELSE default_developer_name END,
           default_support_email = CASE WHEN default_support_email = '' THEN ?5 ELSE default_support_email END,
           default_marketing_url = CASE WHEN default_marketing_url = '' THEN ?6 ELSE default_marketing_url END,
           default_privacy_url = CASE WHEN default_privacy_url = '' THEN ?7 ELSE default_privacy_url END,
           updated_at = ?8
       WHERE id = ?9;`,
      [
        firebaseUid,
        displayName,
        photoURL,
        defaultDeveloperName,
        defaultSupportEmail,
        defaultMarketingUrl,
        defaultPrivacyUrl,
        nowIso,
        existing.id,
      ]
    );
    console.log(`[migrate] Updated user ${existing.id} (${existing.email})`);
  }
}

function deterministicCollisionPkgId(projectId: string): string {
  const prefix = projectId
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 12);
  const hash = crypto.createHash('sha256').update(projectId).digest('hex').slice(0, 8);
  return `pkg-${prefix || 'proj'}-${hash}`;
}

async function resolveProjectPackageId(
  db: DatabaseClient,
  sanitizedId: string,
  requestedPkgId: string,
  existingPkgId?: string
): Promise<string> {
  const collision = await db.queryFirst<{ id: string }>(
    `SELECT id FROM projects WHERE mcp_package_id = ?1 AND id != ?2 LIMIT 1;`,
    [requestedPkgId, sanitizedId]
  );
  if (!collision) {
    return requestedPkgId;
  }
  if (existingPkgId) {
    const existingCollision = await db.queryFirst<{ id: string }>(
      `SELECT id FROM projects WHERE mcp_package_id = ?1 AND id != ?2 LIMIT 1;`,
      [existingPkgId, sanitizedId]
    );
    if (!existingCollision) {
      return existingPkgId;
    }
  }
  const candidate = deterministicCollisionPkgId(sanitizedId);
  const candidateCollision = await db.queryFirst<{ id: string }>(
    `SELECT id FROM projects WHERE mcp_package_id = ?1 AND id != ?2 LIMIT 1;`,
    [candidate, sanitizedId]
  );
  return candidateCollision ? `pkg-${crypto.randomUUID()}` : candidate;
}

async function migrateFirestoreProjects(
  db: DatabaseClient,
  store: D1Store,
  rawProjects: Record<string, unknown>[],
  dryRun: boolean,
  counters: MigrationCounters,
  ownerMap: Map<string, string>
): Promise<void> {
  const nowIso = new Date().toISOString();

  for (const raw of rawProjects) {
    const projectId = String(raw.id || '').trim();
    const rawOwnerId = String(raw.ownerId || '').trim();
    if (!projectId || !rawOwnerId) {
      console.warn('[migrate] Skipping Firestore project missing id or ownerId');
      continue;
    }

    const canonicalOwnerId = await resolveCanonicalUserId(db, store, rawOwnerId, ownerMap);
    const createdAt = String(raw.createdAt || raw.updatedAt || raw.updatedAtIso || nowIso);
    const updatedAt = String(raw.updatedAtIso || raw.updatedAt || createdAt);

    const candidate = {
      ...raw,
      id: projectId,
      ownerId: canonicalOwnerId,
      updatedAtIso: updatedAt,
    } as unknown as ListingProject;

    const sanitized = sanitizeProjectForStorage(candidate, canonicalOwnerId, updatedAt);

    const existing = await db.queryFirst<{
      id: string;
      owner_id: string;
      mcp_package_id: string;
      data_json: string;
      is_published_mcp: number;
      updated_at: string;
    }>(`SELECT id, owner_id, mcp_package_id, data_json, is_published_mcp, updated_at FROM projects WHERE id = ?1 LIMIT 1;`, [
      sanitized.id,
    ]);

    if (existing) {
      const nextPkgId = await resolveProjectPackageId(
        db,
        sanitized.id,
        sanitized.mcpPackageId,
        existing.mcp_package_id
      );
      const finalSanitized = { ...sanitized, mcpPackageId: nextPkgId };
      const finalDataJson = JSON.stringify(finalSanitized);

      if (existing.data_json === finalDataJson && existing.owner_id === canonicalOwnerId) {
        counters.projectsSkipped += 1;
        console.log(`[migrate] Skipped existing project ${finalSanitized.id} ("${finalSanitized.name}")`);
        continue;
      }

      counters.projectsUpdated += 1;
      if (dryRun) {
        console.log(`[dry-run] Would update project ${finalSanitized.id} ("${finalSanitized.name}")`);
        continue;
      }

      await db.run(
        `UPDATE projects
         SET owner_id = ?1,
             name = ?2,
             slug = ?3,
             product_type = ?4,
             visual_track = ?5,
             repo_url = ?6,
             selected_template_id = ?7,
             mcp_package_id = ?8,
             data_json = ?9,
             updated_at = ?10
         WHERE id = ?11;`,
        [
          canonicalOwnerId,
          finalSanitized.name,
          finalSanitized.slug,
          finalSanitized.productType,
          finalSanitized.visualTrack,
          finalSanitized.repoUrl,
          finalSanitized.selectedTemplateId,
          finalSanitized.mcpPackageId,
          finalDataJson,
          updatedAt,
          finalSanitized.id,
        ]
      );
      console.log(`[migrate] Updated project ${finalSanitized.id} ("${finalSanitized.name}")`);
      continue;
    }

    counters.projectsInserted += 1;
    if (dryRun) {
      console.log(
        `[dry-run] Would insert project ${sanitized.id} ("${sanitized.name}", owner=${canonicalOwnerId})`
      );
      continue;
    }

    const nextPkgId = await resolveProjectPackageId(db, sanitized.id, sanitized.mcpPackageId);
    const finalSanitized = { ...sanitized, mcpPackageId: nextPkgId };
    const isPublished = raw.isPublishedMcp ? 1 : 0;

    await db.run(
      `INSERT INTO projects (
        id, owner_id, name, slug, product_type, visual_track, repo_url,
        selected_template_id, mcp_package_id, data_json, is_published_mcp, created_at, updated_at
      ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13);`,
      [
        finalSanitized.id,
        canonicalOwnerId,
        finalSanitized.name,
        finalSanitized.slug,
        finalSanitized.productType,
        finalSanitized.visualTrack,
        finalSanitized.repoUrl,
        finalSanitized.selectedTemplateId,
        finalSanitized.mcpPackageId,
        JSON.stringify(finalSanitized),
        isPublished,
        createdAt,
        updatedAt,
      ]
    );
    console.log(
      `[migrate] Inserted project ${finalSanitized.id} ("${finalSanitized.name}", owner=${canonicalOwnerId})`
    );
  }
}

async function migrateFirestoreTemplates(
  db: DatabaseClient,
  store: D1Store,
  rawTemplates: Record<string, unknown>[],
  dryRun: boolean,
  counters: MigrationCounters,
  ownerMap: Map<string, string>
): Promise<void> {
  const nowIso = new Date().toISOString();

  for (const raw of rawTemplates) {
    const templateId = String(raw.id || '').trim();
    const rawOwnerId = String(raw.ownerId || '').trim();
    if (!templateId || !rawOwnerId) {
      console.warn('[migrate] Skipping Firestore template missing id or ownerId');
      continue;
    }

    const canonicalOwnerId = await resolveCanonicalUserId(db, store, rawOwnerId, ownerMap);
    const tpl = raw as unknown as StoreTemplate & { createdAt?: string; updatedAt?: string };
    const name = String(tpl.name || '').trim().slice(0, 80) || 'Extracted Template';
    const sourceAppName = String(tpl.sourceAppName || '').slice(0, 80);
    const track = tpl.track === 'app_editorial' ? 'app_editorial' : 'game_popout';
    const palette = (
      Array.isArray(tpl.palette) && tpl.palette.length > 0 ? tpl.palette : ['#0B0F19', '#2563EB']
    )
      .slice(0, 6)
      .map((c) => String(c).slice(0, 32));
    const paletteJson = JSON.stringify(palette);
    const typographyStyle = String(tpl.typographyStyle || '').slice(0, 200);
    const layoutNotes = String(tpl.layoutNotes || '').slice(0, 600);
    const promptRecipe = String(tpl.promptRecipe || '').slice(0, 1200);
    const previewUrl =
      typeof tpl.previewUrl === 'string' && !tpl.previewUrl.startsWith('data:')
        ? tpl.previewUrl.slice(0, 500)
        : '';
    const createdAt = String(tpl.createdAt || tpl.updatedAt || nowIso);
    const updatedAt = String(tpl.updatedAt || createdAt);

    const existing = await db.queryFirst<{
      id: string;
      owner_id: string;
      name: string;
      palette_json: string;
      prompt_recipe: string;
    }>(`SELECT id, owner_id, name, palette_json, prompt_recipe FROM templates WHERE id = ?1 LIMIT 1;`, [
      templateId,
    ]);

    if (existing) {
      if (
        existing.owner_id === canonicalOwnerId &&
        existing.name === name &&
        existing.palette_json === paletteJson &&
        existing.prompt_recipe === promptRecipe
      ) {
        counters.templatesSkipped += 1;
        console.log(`[migrate] Skipped existing template ${templateId}`);
        continue;
      }

      counters.templatesUpdated += 1;
      if (dryRun) {
        console.log(`[dry-run] Would update template ${templateId}`);
        continue;
      }

      await db.run(
        `UPDATE templates
         SET owner_id = ?1, name = ?2, source_app_name = ?3, track = ?4, palette_json = ?5,
             typography_style = ?6, layout_notes = ?7, prompt_recipe = ?8, preview_url = ?9, updated_at = ?10
         WHERE id = ?11;`,
        [
          canonicalOwnerId,
          name,
          sourceAppName,
          track,
          paletteJson,
          typographyStyle,
          layoutNotes,
          promptRecipe,
          previewUrl,
          updatedAt,
          templateId,
        ]
      );
      console.log(`[migrate] Updated template ${templateId}`);
      continue;
    }

    counters.templatesInserted += 1;
    if (dryRun) {
      console.log(`[dry-run] Would insert template ${templateId} (owner=${canonicalOwnerId})`);
      continue;
    }

    await db.run(
      `INSERT INTO templates (
        id, owner_id, name, source_app_name, track, palette_json,
        typography_style, layout_notes, prompt_recipe, preview_url, created_at, updated_at
      ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12);`,
      [
        templateId,
        canonicalOwnerId,
        name,
        sourceAppName,
        track,
        paletteJson,
        typographyStyle,
        layoutNotes,
        promptRecipe,
        previewUrl,
        createdAt,
        updatedAt,
      ]
    );
    console.log(`[migrate] Inserted template ${templateId} (owner=${canonicalOwnerId})`);
  }
}

async function migrateMcpKeys(
  db: DatabaseClient,
  store: D1Store,
  mcpKeysFilePath: string,
  mcpKeyEncSecret: string,
  dryRun: boolean,
  counters: MigrationCounters,
  ownerMap: Map<string, string>
): Promise<void> {
  const resolved = path.resolve(mcpKeysFilePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`mcp_keys.json file not found: ${resolved}`);
  }
  const rawList = JSON.parse(fs.readFileSync(resolved, 'utf-8')) as Partial<McpKeyRecord>[];
  if (!Array.isArray(rawList)) {
    throw new Error(`Expected JSON array in ${resolved}`);
  }

  for (const rec of rawList) {
    const ownerId = String(rec.ownerId || '').trim();
    const rawKey = String(rec.key || '').trim();
    if (!ownerId || !rawKey) {
      console.warn('[migrate] Skipping mcp_keys.json entry missing ownerId or key');
      continue;
    }

    const parsedGranted = Number(rec.grantedCents);
    const grantedCents = Math.max(
      0,
      Math.round(Number.isFinite(parsedGranted) ? parsedGranted : WELCOME_CREDIT_CENTS)
    );
    const parsedSpent = Number(rec.spentCents);
    const spentCents = Math.max(0, Math.round(Number.isFinite(parsedSpent) ? parsedSpent : 0));
    const parsedBalance = Number(rec.balanceCents);
    const balanceCents = Math.max(
      0,
      Math.round(
        Number.isFinite(parsedBalance) ? parsedBalance : Math.max(0, grantedCents - spentCents)
      )
    );
    const ownerEmail = String(rec.ownerEmail || `${ownerId}@launchcraft.local`).trim().slice(0, 254);
    const emailNorm = normalizeEmail(ownerEmail);
    const ownerName = String(rec.ownerName || ownerEmail.split('@')[0] || 'LaunchCraft Maker')
      .trim()
      .slice(0, 120);
    const createdAtIso = String(rec.createdAtIso || new Date().toISOString());
    const lastUsedAtIso = rec.lastUsedAtIso ? String(rec.lastUsedAtIso) : null;
    const parsedCallCount = Number(rec.callCount);
    const callCount = Math.max(
      0,
      Math.round(Number.isFinite(parsedCallCount) ? parsedCallCount : 0)
    );
    const revoked = rec.revoked ? 1 : 0;
    const keyHash = String(rec.keyHash || hashMcpKey(rawKey)).trim();
    const keyPrefix = String(rec.keyPrefix || rawKey.slice(0, 12)).trim();

    const mappedUser =
      (await store.getUserById(ownerMap.get(ownerId) || ownerId)) ||
      (rec.ownerEmail ? await store.getUserByEmail(emailNorm) : null);

    let canonicalUserId = mappedUser?.id || ownerMap.get(ownerId) || ownerId;
    ownerMap.set(ownerId, canonicalUserId);

    const existingKey = await db.queryFirst<{ id: string; user_id: string }>(
      `SELECT id, user_id FROM mcp_keys WHERE key_hash = ?1 LIMIT 1;`,
      [keyHash]
    );

    if (existingKey) {
      canonicalUserId = existingKey.user_id;
      counters.mcpKeysSkipped += 1;
      console.log(`[migrate] Skipped existing MCP key ${keyPrefix}... for user ${canonicalUserId}`);
    } else {
      counters.mcpKeysInserted += 1;
      const keyId = `mig_key_${keyHash.slice(0, 24)}`;
      const keyEncrypted = encryptMcpKey(rawKey, mcpKeyEncSecret);

      if (dryRun) {
        console.log(
          `[dry-run] Would migrate MCP key ${keyPrefix}... for user ${canonicalUserId} (granted=${grantedCents}, balance=${balanceCents}, spent=${spentCents})`
        );
      } else {
        const nowIso = new Date().toISOString();
        if (!mappedUser) {
          await db.batch([
            {
              sql: `INSERT INTO users (
                id, email, email_normalized, email_verified, display_name, photo_url,
                google_sub, firebase_uid, default_developer_name, default_support_email,
                default_marketing_url, default_privacy_url,
                granted_cents, balance_cents, spent_cents, created_at, updated_at
              ) VALUES (?1, ?2, ?3, 1, ?4, '', NULL, ?5, ?4, ?2, '', '', ?6, ?7, ?8, ?9, ?9);`,
              params: [
                canonicalUserId,
                ownerEmail,
                emailNorm,
                ownerName,
                ownerId,
                grantedCents,
                balanceCents,
                spentCents,
                createdAtIso,
              ],
            },
            {
              sql: `INSERT INTO mcp_keys (
                id, user_id, key_hash, key_prefix, key_encrypted, call_count, last_used_at, revoked, created_at
              ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9);`,
              params: [
                keyId,
                canonicalUserId,
                keyHash,
                keyPrefix,
                keyEncrypted,
                callCount,
                lastUsedAtIso,
                revoked,
                createdAtIso,
              ],
            },
          ]);
          counters.usersCreated += 1;
        } else {
          await db.batch([
            {
              sql: `UPDATE users
                    SET granted_cents = ?1,
                        balance_cents = ?2,
                        spent_cents = ?3,
                        display_name = CASE WHEN display_name = '' THEN ?4 ELSE display_name END,
                        updated_at = ?5
                    WHERE id = ?6;`,
              params: [grantedCents, balanceCents, spentCents, ownerName, nowIso, canonicalUserId],
            },
            {
              sql: `INSERT INTO mcp_keys (
                id, user_id, key_hash, key_prefix, key_encrypted, call_count, last_used_at, revoked, created_at
              ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9);`,
              params: [
                keyId,
                canonicalUserId,
                keyHash,
                keyPrefix,
                keyEncrypted,
                callCount,
                lastUsedAtIso,
                revoked,
                createdAtIso,
              ],
            },
          ]);
          counters.usersUpdated += 1;
        }
        console.log(
          `[migrate] Inserted MCP key ${keyPrefix}... and synced balances for user ${canonicalUserId} (balance=${balanceCents})`
        );
      }
    }

    const transactions = Array.isArray(rec.recentTransactions) ? rec.recentTransactions : [];
    const activeKeyId = existingKey?.id || `mig_key_${keyHash.slice(0, 24)}`;

    for (const tx of transactions) {
      if (!tx || typeof tx !== 'object') continue;
      const action = String(tx.action || 'unknown');
      const parsedCost = Number(tx.costCents);
      const costCents = Number.isFinite(parsedCost) ? Math.round(parsedCost) : 0;
      const parsedBalanceAfter = Number(tx.balanceAfterCents);
      const balanceAfterCents = Number.isFinite(parsedBalanceAfter)
        ? Math.round(parsedBalanceAfter)
        : 0;
      const timestampIso = String(tx.timestampIso || createdAtIso);
      const txId = deterministicTxId(canonicalUserId, {
        action,
        costCents,
        balanceAfterCents,
        timestampIso,
      });

      const existingTx = await db.queryFirst<{ id: string }>(
        `SELECT id FROM credit_transactions
         WHERE id = ?1
            OR (user_id = ?2 AND action = ?3 AND cost_cents = ?4 AND balance_after_cents = ?5 AND created_at = ?6)
         LIMIT 1;`,
        [txId, canonicalUserId, action, costCents, balanceAfterCents, timestampIso]
      );

      if (existingTx) {
        counters.transactionsSkipped += 1;
        continue;
      }

      // If Firestore user migration inserted a synthetic welcome_bonus row first, replace its timestamp
      // with the real historical welcome_bonus timestamp instead of creating a duplicate welcome row.
      if (action === 'welcome_bonus') {
        const placeholderWelcome = await db.queryFirst<{ id: string }>(
          `SELECT id FROM credit_transactions WHERE id = ?1 LIMIT 1;`,
          [`mig_welcome_${canonicalUserId}`]
        );
        if (placeholderWelcome) {
          counters.transactionsSkipped += 1;
          if (!dryRun) {
            await db.run(
              `UPDATE credit_transactions SET created_at = ?1, balance_after_cents = ?2 WHERE id = ?3;`,
              [timestampIso, balanceAfterCents, placeholderWelcome.id]
            );
          }
          continue;
        }
      }

      counters.transactionsInserted += 1;
      if (dryRun) {
        console.log(
          `[dry-run] Would insert tx ${txId} (${action}, cost=${costCents}, after=${balanceAfterCents})`
        );
        continue;
      }

      await db.run(
        `INSERT INTO credit_transactions (
          id, user_id, mcp_key_id, action, cost_cents, balance_after_cents, created_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7);`,
        [
          txId,
          canonicalUserId,
          action === 'welcome_bonus' ? null : activeKeyId,
          action,
          costCents,
          balanceAfterCents,
          timestampIso,
        ]
      );
    }
  }
}

async function migrateGeneratedAssetsToR2(
  r2: R2Storage,
  generatedDirPath: string,
  dryRun: boolean,
  counters: MigrationCounters
): Promise<void> {
  const resolved = path.resolve(generatedDirPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`generated_assets directory not found: ${resolved}`);
  }

  const entries = fs.readdirSync(resolved, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile() || entry.name.startsWith('.')) continue;

    const filename = entry.name;
    const key = `generated/${filename}`;
    const fullPath = path.join(resolved, filename);
    const contentType = inferMimeType(filename);

    const head = await r2.headObject(key);
    if (head.exists) {
      counters.r2Skipped += 1;
      console.log(`[migrate] Skipped existing R2 object ${key}`);
      continue;
    }

    const buffer = fs.readFileSync(fullPath);
    counters.r2Uploaded += 1;
    if (dryRun) {
      console.log(
        `[dry-run] Would upload ${key} (${buffer.length} bytes, ${contentType}, mode=${r2.mode})`
      );
      continue;
    }

    await r2.putObject(key, buffer, {
      contentType,
      cacheControl: 'public, max-age=31536000, immutable',
    });
    console.log(`[migrate] Uploaded ${key} (${buffer.length} bytes, ${contentType}, mode=${r2.mode})`);
  }
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printUsage();
    return;
  }

  const hasRemoteDb = Boolean(process.env.D1_PROXY_URL?.trim() && process.env.D1_PROXY_SECRET?.trim());
  const defaultDataDir = process.env.DATA_DIR
    ? path.resolve(process.env.DATA_DIR)
    : path.resolve(process.cwd(), 'data');
  const defaultSqliteFile = path.resolve(defaultDataDir, 'launchcraft.sqlite');

  // In dry-run without D1_PROXY_URL and without an existing local sqlite file, use :memory:
  // so dry-run never creates stray sqlite files on disk.
  const db = createDatabaseClient(
    !hasRemoteDb && opts.dryRun && !fs.existsSync(defaultSqliteFile)
      ? { sqlitePath: ':memory:' }
      : undefined
  );
  const mcpKeyEncSecret = resolveMcpKeyEncSecret(opts.dryRun);
  const store = new D1Store(db, mcpKeyEncSecret);
  const r2 = createR2Storage();

  console.log(
    `[migrate] Starting migration (dryRun=${opts.dryRun}, dbMode=${db.mode}, r2Mode=${r2.mode})`
  );

  const counters: MigrationCounters = {
    usersCreated: 0,
    usersUpdated: 0,
    usersSkipped: 0,
    projectsInserted: 0,
    projectsUpdated: 0,
    projectsSkipped: 0,
    templatesInserted: 0,
    templatesUpdated: 0,
    templatesSkipped: 0,
    mcpKeysInserted: 0,
    mcpKeysSkipped: 0,
    transactionsInserted: 0,
    transactionsSkipped: 0,
    r2Uploaded: 0,
    r2Skipped: 0,
  };
  const ownerMap = new Map<string, string>();

  try {
    if (!opts.skipFirestore) {
      const fsData = await loadFirestoreExport(opts);
      console.log(
        `[migrate] Loaded Firestore data: ${fsData.users.length} users, ${fsData.projects.length} projects, ${fsData.templates.length} templates`
      );
      await migrateFirestoreUsers(db, store, fsData.users, opts.dryRun, counters, ownerMap);
      await migrateFirestoreProjects(db, store, fsData.projects, opts.dryRun, counters, ownerMap);
      await migrateFirestoreTemplates(db, store, fsData.templates, opts.dryRun, counters, ownerMap);
    }

    if (opts.mcpKeysFilePath) {
      await migrateMcpKeys(
        db,
        store,
        opts.mcpKeysFilePath,
        mcpKeyEncSecret,
        opts.dryRun,
        counters,
        ownerMap
      );
    }

    if (!opts.skipR2 && opts.generatedDirPath) {
      await migrateGeneratedAssetsToR2(r2, opts.generatedDirPath, opts.dryRun, counters);
    }

    console.log('\n[migrate] Summary:', JSON.stringify(counters, null, 2));
  } finally {
    db.close();
  }
}

main().catch((err) => {
  console.error('[migrate] Fatal error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
