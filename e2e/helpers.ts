import type { Browser, BrowserContext } from '@playwright/test';
import { createHmac } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';
export const EVIDENCE_DIR = join(__dirname, '..', '..', 'evidence');

export function ensureDir(sub = '') {
  const dir = sub ? join(EVIDENCE_DIR, sub) : EVIDENCE_DIR;
  mkdirSync(dir, { recursive: true });
  return dir;
}

function loadEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    const raw = readFileSync(join(__dirname, '..', '.env'), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch { /* fallback to process.env */ }
  return { ...out, ...process.env } as Record<string, string>;
}

const JWT_SECRET = loadEnv().JWT_SECRET || 'test-jwt-secret';

export function signAccessToken(userId: string, role: 'MEMBER' | 'ADMIN'): string {
  // access token ต้องผูกกับเซสชันที่ยังไม่ถูกยกเลิก (familyId) — สร้าง/รีเซ็ตเซสชันทดสอบของผู้ใช้นี้
  const fid = `e2e_${userId}`;
  psql(`INSERT INTO "Session" (id, "userId", "familyId", "refreshTokenHash", "expiresAt", "createdAt")
    VALUES ('s_${fid}', '${userId}', '${fid}', 'e2e-${fid}', NOW() + INTERVAL '1 day', NOW())
    ON CONFLICT (id) DO UPDATE SET "revokedAt" = NULL, "expiresAt" = NOW() + INTERVAL '1 day';`);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({ sub: userId, role, fid, iat: now, exp: now + 3600 })).toString('base64url');
  const sig = createHmac('sha256', JWT_SECRET).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${sig}`;
}

export function psql(sql: string): string {
  try {
    return execFileSync('docker', ['compose', 'exec', '-T', 'db', 'psql', '-U', 'tembo', '-d', 'tembo', '-tAc', sql], { cwd: join(__dirname, '..'), encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  } catch (e) {
    // ไม่มี Docker (เช่น รันบน Linux ที่ลง PostgreSQL ไว้เอง) → ใช้ psql ในเครื่องกับ DATABASE_URL
    const url = (process.env.DATABASE_URL ?? readEnvVar('DATABASE_URL'))?.split('?')[0];
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT' && !/no configuration file|not found|Cannot connect to the Docker|docker API|docker daemon|docker.sock/i.test(String((e as { stderr?: unknown }).stderr ?? ''))) throw e;
    if (!url) throw e;
    return execFileSync('psql', [url, '-tAc', sql], { encoding: 'utf8' }).trim();
  }
}

function readEnvVar(key: string): string | undefined {
  try {
    const m = readFileSync(join(__dirname, '..', '.env'), 'utf8').match(new RegExp(`^\\s*${key}\\s*=\\s*(.*)$`, 'm'));
    return m?.[1].trim().replace(/^["']|["']$/g, '');
  } catch { return undefined; }
}

export interface E2EUser {
  id: string;
  email: string;
  cmuEmail: string | null;
  role: 'MEMBER' | 'ADMIN';
  token: string;
}

export function ensureUser(opts: {
  email: string;
  name: string;
  role?: 'MEMBER' | 'ADMIN';
  cmuEmail?: string | null;
  balance?: number;
  discoverable?: boolean;
}): E2EUser {
  const role = opts.role ?? 'MEMBER';
  const balance = opts.balance ?? 500;
  const discoverable = opts.discoverable ?? true;
  const cmuVal = opts.cmuEmail ? `'${opts.cmuEmail}'` : 'NULL';
  const cmuAt = opts.cmuEmail ? 'NOW()' : 'NULL';
  const id = `e2e_${opts.email.split('@')[0].replace(/[^a-z0-9]/gi, '')}`;
  const refCode = id.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-6).padEnd(6, 'X');

  const dummyHash = 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';

  psql(`
    INSERT INTO "User" (id, email, "displayName", faculty, "studyYear", interests, role, "referralCode", "cmuEmail", "cmuVerifiedAt", discoverable, "passwordHash", "passwordSetAt", "termsAcceptedAt", "termsVersion", "createdAt", "updatedAt")
    VALUES ('${id}', '${opts.email}', '${opts.name}', 'วิศวกรรมศาสตร์', 4, ARRAY['เทคโนโลยี'], '${role}', '${refCode}', ${cmuVal}, ${cmuAt}, ${discoverable}, '${dummyHash}', NOW(), NOW(), '2026-12-28', NOW(), NOW())
    ON CONFLICT (email) DO UPDATE SET
      "displayName" = EXCLUDED."displayName",
      role = EXCLUDED.role,
      "cmuEmail" = EXCLUDED."cmuEmail",
      "cmuVerifiedAt" = EXCLUDED."cmuVerifiedAt",
      discoverable = EXCLUDED.discoverable,
      "passwordHash" = COALESCE("User"."passwordHash", EXCLUDED."passwordHash"),
      "passwordSetAt" = COALESCE("User"."passwordSetAt", EXCLUDED."passwordSetAt"),
      "termsAcceptedAt" = COALESCE("User"."termsAcceptedAt", NOW()),
      "termsVersion" = '2026-12-28',
      "updatedAt" = NOW();
  `);

  const actualId = psql(`SELECT id FROM "User" WHERE email = '${opts.email}';`);
  const walletId = `w_${actualId}`;
  psql(`
    INSERT INTO "Wallet" (id, kind, "userId", balance, "createdAt")
    VALUES ('${walletId}', 'USER', '${actualId}', ${balance}, NOW())
    ON CONFLICT ("userId") DO UPDATE SET balance = ${balance};
  `);

  return {
    id: actualId,
    email: opts.email,
    cmuEmail: opts.cmuEmail ?? null,
    role,
    token: signAccessToken(actualId, role),
  };
}

export async function contextAs(browser: Browser, user: E2EUser, viewport?: { width: number; height: number }): Promise<BrowserContext> {
  const ctx = await browser.newContext({ baseURL: BASE_URL, ...(viewport ? { viewport } : {}) });
  const url = new URL(BASE_URL);
  await ctx.addCookies([
    { name: 'tembo_at', value: user.token, domain: url.hostname, path: '/', httpOnly: true, sameSite: 'Lax', secure: url.protocol === 'https:' },
    { name: 'tembo_lang', value: 'en', domain: url.hostname, path: '/' },
  ]);
  return ctx;
}

export const future = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
