import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface McpKeyRecord {
  key: string;
  keyHash: string;
  keyPrefix: string;
  ownerId: string;
  ownerEmail: string;
  ownerName: string;
  createdAtIso: string;
  lastUsedAtIso?: string;
  callCount: number;
  revoked?: boolean;
}

export function hashMcpKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey.trim()).digest('hex');
}

export function generateMcpKey(): string {
  return `lc_live_${crypto.randomBytes(24).toString('hex')}`;
}

export function maskMcpKey(rawKey: string): string {
  const clean = rawKey.trim();
  if (clean.length <= 16) return `${clean.slice(0, 6)}••••`;
  return `${clean.slice(0, 12)}••••${clean.slice(-4)}`;
}

export function extractBearerOrHeaderKey(headers: {
  authorization?: string;
  'x-launchcraft-key'?: string;
  'x-api-key'?: string;
}, queryApiKey?: string): string | null {
  const auth = String(headers.authorization || '').trim();
  if (/^Bearer\s+/i.test(auth)) {
    const token = auth.replace(/^Bearer\s+/i, '').trim();
    if (token) return token;
  }
  const xKey = String(headers['x-launchcraft-key'] || headers['x-api-key'] || '').trim();
  if (xKey) return xKey;
  const qKey = String(queryApiKey || '').trim();
  if (qKey) return qKey;
  return null;
}

export class McpKeyStore {
  private readonly filePath: string;
  private records: McpKeyRecord[] = [];

  constructor(filePath: string) {
    this.filePath = path.resolve(filePath);
    this.load();
  }

  private load() {
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as McpKeyRecord[];
        if (Array.isArray(parsed)) {
          this.records = parsed;
        }
      }
    } catch {
      this.records = [];
    }
  }

  private persist() {
    try {
      fs.writeFileSync(this.filePath, JSON.stringify(this.records, null, 2), 'utf-8');
    } catch {
      // ignore disk write errors in read-only environments
    }
  }

  getActiveByOwner(ownerId: string): McpKeyRecord | null {
    return this.records.find((r) => r.ownerId === ownerId && !r.revoked) || null;
  }

  issueOrGet(ownerId: string, ownerEmail = '', ownerName = ''): McpKeyRecord {
    const existing = this.getActiveByOwner(ownerId);
    if (existing) return existing;
    return this.rotate(ownerId, ownerEmail, ownerName);
  }

  rotate(ownerId: string, ownerEmail = '', ownerName = ''): McpKeyRecord {
    for (const r of this.records) {
      if (r.ownerId === ownerId && !r.revoked) {
        r.revoked = true;
      }
    }
    const rawKey = generateMcpKey();
    const next: McpKeyRecord = {
      key: rawKey,
      keyHash: hashMcpKey(rawKey),
      keyPrefix: rawKey.slice(0, 12),
      ownerId,
      ownerEmail,
      ownerName,
      createdAtIso: new Date().toISOString(),
      callCount: 0,
      revoked: false,
    };
    this.records.push(next);
    this.persist();
    return next;
  }

  verifyAndTouch(rawKey: string): McpKeyRecord | null {
    const h = hashMcpKey(rawKey);
    const found = this.records.find((r) => r.keyHash === h && !r.revoked);
    if (!found) return null;
    found.callCount += 1;
    found.lastUsedAtIso = new Date().toISOString();
    this.persist();
    return found;
  }
}
