import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request } from 'express';

const SESSION_COOKIE_NAME = 'pace_session';
const LEGACY_SESSION_COOKIE_NAME = 'focuspulse_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

let cachedSecret: string | null = null;

export function getSessionSecret(): string {
  if (cachedSecret) return cachedSecret;
  const fromEnv = process.env.SESSION_SECRET?.trim();
  if (fromEnv) return (cachedSecret = fromEnv);
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET must be set in production.');
  }
  const file = path.join(process.cwd(), 'data', '.session-secret');
  try {
    cachedSecret = fs.readFileSync(file, 'utf8').trim();
  } catch {
    cachedSecret = crypto.randomBytes(32).toString('hex');
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, cachedSecret, { mode: 0o600 });
    } catch {
      // Keep secret in memory only if disk write fails
    }
  }
  return cachedSecret;
}

export const newRecoveryCode = (): string =>
  (crypto.randomBytes(10).toString('hex').toUpperCase().match(/.{5}/g) ?? []).join('-');

export const normalizeRecoveryCode = (code: string): string =>
  code.replace(/[^a-z0-9]/gi, '').toUpperCase();

export interface PasswordCheckResult {
  valid: boolean;
  hasMinLength: boolean;
  hasLetter: boolean;
  hasUppercase: boolean;
  hasNumber: boolean;
  message?: string;
}

export function validateUsername(raw: string): { valid: boolean; value: string; message?: string } {
  const value = raw.trim();
  if (value.length < 3 || value.length > 24) {
    return { valid: false, value, message: 'Username must be between 3 and 24 characters.' };
  }
  if (!/^[a-zA-Z0-9._-]+$/.test(value)) {
    return {
      valid: false,
      value,
      message: 'Username may only use letters, numbers, dots, underscores, or hyphens.',
    };
  }
  return { valid: true, value };
}

export function validatePassword(password: string): PasswordCheckResult {
  const hasMinLength = password.length >= 8;
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasUppercase = /[A-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const valid = hasMinLength && hasLetter && hasUppercase && hasNumber;

  let message: string | undefined;
  if (!valid) {
    message =
      'Password must be at least 8 characters and include letters, at least one capital letter, and at least one number.';
  }

  return { valid, hasMinLength, hasLetter, hasUppercase, hasNumber, message };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hashHex] = stored.split(':');
  if (!salt || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export interface SessionPayload {
  userId: number;
  username: string;
  exp: number;
}

export function createSessionToken(userId: number, username: string): string {
  const payload: SessionPayload = {
    userId,
    username,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined): SessionPayload | null {
  if (!token) return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed || typeof parsed.userId !== 'number' || typeof parsed.username !== 'string') {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function readSessionCookie(req: Request): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  const cookies = new Map<string, string>();
  const pairs = header.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    const rawVal = pair.slice(idx + 1).trim();
    try {
      cookies.set(key, decodeURIComponent(rawVal));
    } catch {
      cookies.set(key, rawVal);
    }
  }
  return cookies.get(SESSION_COOKIE_NAME) ?? cookies.get(LEGACY_SESSION_COOKIE_NAME);
}

export { LEGACY_SESSION_COOKIE_NAME, SESSION_COOKIE_NAME, SESSION_TTL_MS };
