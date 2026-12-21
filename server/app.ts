import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import {
  createSessionToken,
  hashPassword,
  readSessionCookie,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  validatePassword,
  validateUsername,
  verifyPassword,
  verifySessionToken,
  newRecoveryCode,
  normalizeRecoveryCode,
} from './auth.js';
import {
  addManualBlock,
  createDatabase,
  createUser,
  deleteBlock,
  findUserById,
  findUserByUsername,
  getLatestPlan,
  getPlanById,
  getStreakSummary,
  listRecentPlans,
  savePlan,
  updateBlock,
  carryOverPlan,
  setCredentials,
  listLater,
  deleteLater,
} from './db.js';
import { generateEnergyPlan } from './planner.js';
import type { AuthUser, BlockKind, EnergyLevel } from './types.js';

interface AuthedRequest extends Request {
  user?: AuthUser;
}

function setSessionCookie(res: Response, user: AuthUser): void {
  const token = createSessionToken(user.id, user.username);
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_MS,
  });
}

export function createApp(dbPath?: string): { app: Express; db: DatabaseSync } {
  const db = createDatabase(dbPath);
  const app = express();

  app.use(cors());
  app.use(express.json());

  const requireAuth = (req: AuthedRequest, res: Response, next: NextFunction) => {
    const token = readSessionCookie(req);
    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Please sign in to continue.' });
      return;
    }
    const user = findUserById(db, payload.userId);
    if (!user) {
      res.status(401).json({ error: 'Session expired. Please sign in again.' });
      return;
    }
    req.user = user;
    next();
  };

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      aiMode: process.env.GEMINI_API_KEY
        ? 'gemini'
        : process.env.OPENAI_API_KEY
        ? 'openai'
        : 'local-fallback',
    });
  });

  app.get('/api/auth/me', (req: AuthedRequest, res) => {
    const token = readSessionCookie(req);
    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ user: null });
      return;
    }
    const user = findUserById(db, payload.userId);
    if (!user) {
      res.status(401).json({ user: null });
      return;
    }
    res.json({ user });
  });

  app.post('/api/auth/register', (req, res) => {
    const body = req.body as { username?: unknown; password?: unknown };
    const rawUsername = typeof body.username === 'string' ? body.username : '';
    const rawPassword = typeof body.password === 'string' ? body.password : '';

    const usernameCheck = validateUsername(rawUsername);
    if (!usernameCheck.valid) {
      res.status(400).json({ error: usernameCheck.message });
      return;
    }

    const pwCheck = validatePassword(rawPassword);
    if (!pwCheck.valid) {
      res.status(400).json({ error: pwCheck.message });
      return;
    }

    const existing = findUserByUsername(db, usernameCheck.value);
    if (existing) {
      res.status(409).json({ error: 'That username is already taken. Try another one.' });
      return;
    }

    const user = createUser(db, usernameCheck.value, hashPassword(rawPassword));
    const recoveryCode = newRecoveryCode();
    setCredentials(db, user.id, hashPassword(normalizeRecoveryCode(recoveryCode)));
    setSessionCookie(res, user);
    res.status(201).json({ user, recoveryCode });
  });

  app.post('/api/auth/login', (req, res) => {
    const body = req.body as { username?: unknown; password?: unknown };
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!username || !password) {
      res.status(400).json({ error: 'Enter both your username and password.' });
      return;
    }

    const record = findUserByUsername(db, username);
    if (!record || !verifyPassword(password, record.password_hash)) {
      res.status(401).json({ error: 'Incorrect username or password.' });
      return;
    }

    const user: AuthUser = { id: record.id, username: record.username };
    setSessionCookie(res, user);
    res.json({ user });
  });

  const resetFails = new Map<string, number>();
  app.post('/api/auth/recovery-code', requireAuth, (req: AuthedRequest, res) => {
    const recoveryCode = newRecoveryCode();
    setCredentials(db, req.user!.id, hashPassword(normalizeRecoveryCode(recoveryCode)));
    res.json({ recoveryCode });
  });

  app.post('/api/auth/reset', (req, res) => {
    const b = req.body as { username?: unknown; recoveryCode?: unknown; newPassword?: unknown };
    const name = typeof b.username === 'string' ? b.username.trim().toLowerCase() : '';
    const code = typeof b.recoveryCode === 'string' ? normalizeRecoveryCode(b.recoveryCode) : '';
    const pw = typeof b.newPassword === 'string' ? b.newPassword : '';
    if ((resetFails.get(name) ?? 0) >= 5) {
      res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
      return;
    }
    const check = validatePassword(pw);
    if (!check.valid) {
      res.status(400).json({ error: check.message });
      return;
    }
    const rec = (name ? findUserByUsername(db, name) : null) as unknown as { id: number; username: string; recovery_hash?: string | null } | null;
    if (!rec?.recovery_hash || !verifyPassword(code, rec.recovery_hash)) {
      resetFails.set(name, (resetFails.get(name) ?? 0) + 1);
      setTimeout(() => resetFails.delete(name), 15 * 60 * 1000).unref();
      res.status(401).json({ error: 'Username or recovery code is incorrect.' });
      return;
    }
    resetFails.delete(name);
    const recoveryCode = newRecoveryCode();
    setCredentials(db, rec.id, hashPassword(normalizeRecoveryCode(recoveryCode)), hashPassword(pw));
    const user: AuthUser = { id: rec.id, username: rec.username };
    setSessionCookie(res, user);
    res.json({ user, recoveryCode });
  });

  app.get('/api/later', requireAuth, (req: AuthedRequest, res) => {
    res.json({ tasks: listLater(db, req.user!.id) });
  });

  app.delete('/api/later/:id', requireAuth, (req: AuthedRequest, res) => {
    deleteLater(db, req.user!.id, Number(req.params.id));
    res.json({ ok: true });
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    res.json({ ok: true });
  });

  app.get('/api/plans/today', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const plan = getLatestPlan(db, userId);
    const streak = getStreakSummary(db, userId);
    res.json({ plan, streak });
  });

  app.get('/api/plans', requireAuth, (req: AuthedRequest, res) => {
    const plans = listRecentPlans(db, req.user!.id, 8);
    res.json({ plans });
  });

  app.get('/api/plans/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid plan id' });
      return;
    }
    const plan = getPlanById(db, id, req.user!.id);
    if (!plan) {
      res.status(404).json({ error: 'Plan not found' });
      return;
    }
    res.json({ plan, streak: getStreakSummary(db, req.user!.id) });
  });

  app.post('/api/plans/generate', requireAuth, async (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const body = req.body as {
      brainDump?: unknown;
      energy?: unknown;
      availableMinutes?: unknown;
      startLabel?: unknown;
    };

    const brainDump = typeof body.brainDump === 'string' ? body.brainDump.trim() : '';
    if (brainDump.length < 3) {
      res.status(400).json({ error: 'Please write at least one task to break down.' });
      return;
    }

    const energy: EnergyLevel =
      body.energy === 'low' || body.energy === 'high' ? body.energy : 'medium';
    const availableMinutes = Math.max(
      15,
      Math.min(480, Math.round(Number(body.availableMinutes) || 60))
    );
    const startLabel = typeof body.startLabel === 'string' ? body.startLabel : undefined;

    const generated = await generateEnergyPlan({
      brainDump,
      energy,
      availableMinutes,
      startLabel,
    });

    const plan = savePlan(db, userId, {
      title: generated.title,
      brainDump,
      energy,
      availableMinutes,
      provider: generated.provider,
      strategyNote: generated.strategyNote,
      blocks: generated.blocks,
    });

    res.status(201).json({ plan, streak: getStreakSummary(db, userId) });
  });

  app.post('/api/plans/:id/carry-over', requireAuth, (req: AuthedRequest, res) => {
    const keepIds: unknown = req.body?.keepIds;
    if (!Array.isArray(keepIds) || !carryOverPlan(db, req.user!.id, Number(req.params.id), keepIds.map(Number))) {
      res.status(400).json({ error: 'Could not carry over tasks.' });
      return;
    }
    res.json({ ok: true });
  });

  app.patch('/api/blocks/:id', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid block id' });
      return;
    }
    const body = req.body as {
      done?: unknown;
      completedMinutes?: unknown;
      title?: unknown;
      durationMinutes?: unknown;
    };
    const updated = updateBlock(db, userId, id, {
      done: typeof body.done === 'boolean' ? body.done : undefined,
      completedMinutes:
        typeof body.completedMinutes === 'number' ? body.completedMinutes : undefined,
      title: typeof body.title === 'string' ? body.title : undefined,
      durationMinutes:
        typeof body.durationMinutes === 'number' ? body.durationMinutes : undefined,
    });

    if (!updated) {
      res.status(404).json({ error: 'Block not found' });
      return;
    }
    res.json({ block: updated, streak: getStreakSummary(db, userId) });
  });

  app.post('/api/plans/:id/blocks', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const planId = Number(req.params.id);
    const body = req.body as { title?: unknown; durationMinutes?: unknown; kind?: unknown };
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!Number.isFinite(planId) || title.length < 2) {
      res.status(400).json({ error: 'Block title must be at least 2 characters.' });
      return;
    }
    const durationMinutes = Math.max(
      1,
      Math.min(480, Math.round(Number(body.durationMinutes) || 15))
    );
    const kind: BlockKind =
      body.kind === 'warmup' || body.kind === 'break' ? body.kind : 'focus';

    const block = addManualBlock(db, userId, planId, { title, durationMinutes, kind });
    if (!block) {
      res.status(404).json({ error: 'Plan not found' });
      return;
    }
    res.status(201).json({ block, streak: getStreakSummary(db, userId) });
  });

  app.delete('/api/blocks/:id', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid block id' });
      return;
    }
    const deleted = deleteBlock(db, userId, id);
    if (!deleted) {
      res.status(404).json({ error: 'Block not found' });
      return;
    }
    res.json({ ok: true, streak: getStreakSummary(db, userId) });
  });

  const distDir = path.join(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return { app, db };
}
