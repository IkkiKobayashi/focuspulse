import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import {
  createSessionToken,
  hashPassword,
  LEGACY_SESSION_COOKIE_NAME,
  newRecoveryCode,
  normalizeRecoveryCode,
  readSessionCookie,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  validatePassword,
  validateUsername,
  verifyPassword,
  verifySessionToken,
} from './auth.js';
import {
  createDatabase,
  createUser,
  findUserById,
  findUserByUsername,
  getUserPreferences,
  setCredentials,
} from './db.js';
import { isAiGatewayConfigured, runPaceAgent } from './agent.js';
import {
  buildTemplateBlocks,
  generateEnergyPlan,
  repaceRemainingBlocks,
  STARTER_TEMPLATES,
} from './planner.js';
import { createSqliteStore, createSupabaseStore, type PaceStore } from './store.js';
import {
  createUserSupabaseClient,
  isSupabaseConfigured,
  verifySupabaseToken,
  type VerifiedSupabaseIdentity,
} from './supabase.js';
import type { AuthUser, BlockKind, EnergyLevel, ThemeId } from './types.js';

export interface SupabaseAuthProvider {
  verifyToken: (token: string) => Promise<VerifiedSupabaseIdentity | null>;
  createStore: (token: string) => PaceStore;
}

export interface CreateAppOptions {
  dbPath?: string;
  supabaseAuth?: SupabaseAuthProvider;
}

interface AuthedRequest extends Request {
  user?: AuthUser;
  store?: PaceStore;
}

function readBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();
  return token ? token : null;
}

function setSessionCookie(res: Response, user: AuthUser): void {
  const token = createSessionToken(Number(user.id), user.username);
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_MS,
  });
}

export function createApp(dbPath: string): { app: Express; db: DatabaseSync };
export function createApp(options?: CreateAppOptions): { app: Express; db: DatabaseSync | null };
export function createApp(
  dbPathOrOptions?: string | CreateAppOptions
): { app: Express; db: DatabaseSync | null } {
  const isStringPath = typeof dbPathOrOptions === 'string';
  const options: CreateAppOptions = isStringPath ? { dbPath: dbPathOrOptions } : dbPathOrOptions ?? {};

  let supabaseProvider: SupabaseAuthProvider | null = null;
  if (!isStringPath) {
    if (options.supabaseAuth) {
      supabaseProvider = options.supabaseAuth;
    } else if (isSupabaseConfigured()) {
      supabaseProvider = {
        verifyToken: verifySupabaseToken,
        createStore: (token) => createSupabaseStore(createUserSupabaseClient(token)),
      };
    }
  }

  const db = supabaseProvider ? null : createDatabase(options.dbPath);
  const sqliteStore = db ? createSqliteStore(db) : null;
  const app = express();

  app.use(cors());
  app.use(express.json());

  const resolveAuth = async (
    req: AuthedRequest
  ): Promise<{ user: AuthUser; store: PaceStore } | { error: string }> => {
    if (supabaseProvider) {
      const token = readBearerToken(req);
      if (!token) return { error: 'Please sign in to continue.' };
      const identity = await supabaseProvider.verifyToken(token);
      if (!identity) return { error: 'Session expired. Please sign in again.' };
      const store = supabaseProvider.createStore(token);
      const rawStart =
        typeof req.headers['x-pace-start-label'] === 'string'
          ? req.headers['x-pace-start-label']
          : undefined;
      const profile = await store.ensureProfile(identity.userId, identity.displayName, rawStart);
      return {
        user: { ...profile, email: identity.email },
        store,
      };
    }

    const token = readSessionCookie(req);
    const payload = verifySessionToken(token);
    if (!payload) return { error: 'Please sign in to continue.' };
    const user = findUserById(db!, payload.userId);
    if (!user) return { error: 'Session expired. Please sign in again.' };
    return { user, store: sqliteStore! };
  };

  const requireAuth = async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const resolved = await resolveAuth(req);
    if ('error' in resolved) {
      res.status(401).json({ error: resolved.error });
      return;
    }
    req.user = resolved.user;
    req.store = resolved.store;
    next();
  };

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      app: 'Pace',
      authProvider: supabaseProvider ? 'supabase' : 'local',
      storage: supabaseProvider ? 'supabase' : 'sqlite',
      aiGatewayConfigured: isAiGatewayConfigured(),
      aiMode: isAiGatewayConfigured()
        ? 'ai-gateway'
        : process.env.GEMINI_API_KEY
        ? 'gemini'
        : process.env.OPENAI_API_KEY
        ? 'openai'
        : 'local-fallback',
    });
  });

  app.post('/api/agent/chat', requireAuth, async (req: AuthedRequest, res) => {
    const body = req.body as {
      message?: unknown;
      history?: unknown;
      startLabel?: unknown;
    };
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (message.length < 2 || message.length > 1000) {
      res.status(400).json({ error: 'Enter a message between 2 and 1,000 characters.' });
      return;
    }
    const history = Array.isArray(body.history)
      ? body.history
          .filter(
            (m): m is { role: 'user' | 'assistant'; content: string } =>
              Boolean(m) &&
              (m.role === 'user' || m.role === 'assistant') &&
              typeof m.content === 'string'
          )
          .slice(-8)
      : [];
    const startLabel = typeof body.startLabel === 'string' ? body.startLabel : undefined;

    const result = await runPaceAgent({
      store: req.store!,
      userId: req.user!.id,
      message,
      history,
      startLabel,
    });
    res.json(result);
  });

  app.get('/api/auth/me', async (req: AuthedRequest, res) => {
    const resolved = await resolveAuth(req);
    if ('error' in resolved) {
      res.status(401).json({ user: null });
      return;
    }
    res.json({
      user: resolved.user,
      authProvider: supabaseProvider ? 'supabase' : 'local',
    });
  });

  app.post('/api/auth/register', (req, res) => {
    if (supabaseProvider || !db) {
      res.status(400).json({ error: 'This instance uses Supabase Auth.' });
      return;
    }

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
    setCredentials(db, Number(user.id), hashPassword(normalizeRecoveryCode(recoveryCode)));
    setSessionCookie(res, user);
    res.status(201).json({ user, recoveryCode });
  });

  app.post('/api/auth/login', (req, res) => {
    if (supabaseProvider || !db) {
      res.status(400).json({ error: 'This instance uses Supabase Auth.' });
      return;
    }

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

    const user: AuthUser = {
      id: record.id,
      username: record.username,
      preferences: getUserPreferences(db, record.id),
    };
    setSessionCookie(res, user);
    res.json({ user });
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    res.clearCookie(LEGACY_SESSION_COOKIE_NAME, { path: '/' });
    res.json({ ok: true });
  });

  const resetFails = new Map<string, number>();

  app.post('/api/auth/recovery-code', requireAuth, (req: AuthedRequest, res) => {
    if (supabaseProvider || !db) {
      res.status(400).json({ error: 'This instance uses Supabase Auth.' });
      return;
    }
    const recoveryCode = newRecoveryCode();
    setCredentials(db, Number(req.user!.id), hashPassword(normalizeRecoveryCode(recoveryCode)));
    res.json({ recoveryCode });
  });

  app.post('/api/auth/reset', (req, res) => {
    if (supabaseProvider || !db) {
      res.status(400).json({ error: 'This instance uses Supabase Auth.' });
      return;
    }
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
    const rec = name ? findUserByUsername(db, name) : null;
    if (!rec?.recovery_hash || !verifyPassword(code, rec.recovery_hash)) {
      resetFails.set(name, (resetFails.get(name) ?? 0) + 1);
      setTimeout(() => resetFails.delete(name), 15 * 60 * 1000).unref();
      res.status(401).json({ error: 'Username or recovery code is incorrect.' });
      return;
    }
    resetFails.delete(name);
    const recoveryCode = newRecoveryCode();
    setCredentials(db, rec.id, hashPassword(normalizeRecoveryCode(recoveryCode)), hashPassword(pw));
    const user: AuthUser = {
      id: rec.id,
      username: rec.username,
      preferences: getUserPreferences(db, rec.id),
    };
    setSessionCookie(res, user);
    res.json({ user, recoveryCode });
  });

  app.patch('/api/user/preferences', requireAuth, async (req: AuthedRequest, res) => {
    const body = req.body as { theme?: unknown; reduceEffects?: unknown; soundEnabled?: unknown };
    const theme: ThemeId | undefined =
      body.theme === 'mint' || body.theme === 'peach' || body.theme === 'sky' ? body.theme : undefined;
    const preferences = await req.store!.updateUserPreferences(req.user!.id, {
      theme,
      reduceEffects: typeof body.reduceEffects === 'boolean' ? body.reduceEffects : undefined,
      soundEnabled: typeof body.soundEnabled === 'boolean' ? body.soundEnabled : undefined,
    });
    res.json({ preferences });
  });

  app.get('/api/templates', requireAuth, (_req, res) => {
    res.json({ templates: STARTER_TEMPLATES });
  });

  app.get('/api/plans/today', requireAuth, async (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const store = req.store!;
    const [plan, streak, thoughts, laterTasks] = await Promise.all([
      store.getLatestPlan(userId),
      store.getStreakSummary(userId),
      store.listParkedThoughts(userId),
      store.listLater(userId),
    ]);
    res.json({ plan, streak, thoughts, laterTasks });
  });

  app.post('/api/plans/:id/carry-over', requireAuth, async (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const store = req.store!;
    const id = Number(req.params.id);
    const body = req.body as { keepIds?: unknown; startLabel?: unknown };
    if (!Number.isFinite(id) || !Array.isArray(body.keepIds)) {
      res.status(400).json({ error: 'Provide keepIds to carry over tasks.' });
      return;
    }
    const startLabel = typeof body.startLabel === 'string' ? body.startLabel : undefined;
    const plan = await store.carryOverPlan(userId, id, body.keepIds.map(Number), startLabel);
    if (!plan) {
      res.status(404).json({ error: 'Plan not found' });
      return;
    }
    const [streak, laterTasks] = await Promise.all([
      store.getStreakSummary(userId),
      store.listLater(userId),
    ]);
    res.json({ plan, streak, laterTasks });
  });

  app.get('/api/later', requireAuth, async (req: AuthedRequest, res) => {
    res.json({ tasks: await req.store!.listLater(req.user!.id) });
  });

  app.delete('/api/later/:id', requireAuth, async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid task id' });
      return;
    }
    await req.store!.deleteLater(req.user!.id, id);
    res.json({ ok: true });
  });

  app.get('/api/plans', requireAuth, async (req: AuthedRequest, res) => {
    const plans = await req.store!.listRecentPlans(req.user!.id, 20);
    res.json({ plans });
  });

  app.get('/api/plans/:id', requireAuth, async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid plan id' });
      return;
    }
    const plan = await req.store!.getPlanById(id, req.user!.id);
    if (!plan) {
      res.status(404).json({ error: 'Plan not found' });
      return;
    }
    res.json({ plan, streak: await req.store!.getStreakSummary(req.user!.id) });
  });

  app.post('/api/plans/generate', requireAuth, async (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const store = req.store!;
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

    const plan = await store.savePlan(userId, {
      title: generated.title,
      brainDump,
      energy,
      availableMinutes,
      provider: generated.provider,
      strategyNote: generated.strategyNote,
      blocks: generated.blocks,
    });

    res.status(201).json({ plan, streak: await store.getStreakSummary(userId) });
  });

  app.post('/api/plans/template', requireAuth, async (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const store = req.store!;
    const body = req.body as { templateId?: unknown; startLabel?: unknown };
    const templateId = typeof body.templateId === 'string' ? body.templateId : '';
    const template = STARTER_TEMPLATES.find((t) => t.id === templateId);
    if (!template) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }

    const startLabel = typeof body.startLabel === 'string' ? body.startLabel : undefined;
    const blocks = buildTemplateBlocks(template, startLabel);
    const plan = await store.savePlan(userId, {
      title: template.title,
      brainDump: template.brainDump,
      energy: template.energy,
      availableMinutes: template.availableMinutes,
      provider: 'local',
      strategyNote: template.strategyNote,
      blocks,
    });

    res.status(201).json({ plan, streak: await store.getStreakSummary(userId) });
  });

  app.patch('/api/plans/:id', requireAuth, async (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid plan id' });
      return;
    }
    const body = req.body as { isPinned?: unknown; title?: unknown };
    const plan = await req.store!.updatePlanMeta(userId, id, {
      isPinned: typeof body.isPinned === 'boolean' ? body.isPinned : undefined,
      title: typeof body.title === 'string' ? body.title : undefined,
    });
    if (!plan) {
      res.status(404).json({ error: 'Plan not found' });
      return;
    }
    res.json({ plan });
  });

  app.post('/api/plans/:id/duplicate', requireAuth, async (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const store = req.store!;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid plan id' });
      return;
    }
    const body = req.body as { useToday?: unknown; startLabel?: unknown };
    const useToday = Boolean(body.useToday);
    const startLabel = typeof body.startLabel === 'string' ? body.startLabel : undefined;
    const plan = await store.duplicatePlan(userId, id, {
      resetDone: true,
      startLabel,
      titleSuffix: useToday ? '' : ' (copy)',
    });
    if (!plan) {
      res.status(404).json({ error: 'Plan not found' });
      return;
    }
    res.status(201).json({ plan, streak: await store.getStreakSummary(userId) });
  });

  app.delete('/api/plans/:id', requireAuth, async (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid plan id' });
      return;
    }
    const deleted = await req.store!.deletePlan(userId, id);
    if (!deleted) {
      res.status(404).json({ error: 'Plan not found' });
      return;
    }
    res.json({ ok: true, streak: await req.store!.getStreakSummary(userId) });
  });

  app.post('/api/plans/:id/reorder', requireAuth, async (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const id = Number(req.params.id);
    const body = req.body as { blockIds?: unknown; startLabel?: unknown };
    if (!Number.isFinite(id) || !Array.isArray(body.blockIds)) {
      res.status(400).json({ error: 'Provide an ordered list of blockIds.' });
      return;
    }
    const orderedIds = body.blockIds.map((v) => Number(v));
    if (!orderedIds.every((n) => Number.isFinite(n))) {
      res.status(400).json({ error: 'Invalid block id in reorder list.' });
      return;
    }
    const startLabel = typeof body.startLabel === 'string' ? body.startLabel : undefined;
    const plan = await req.store!.reorderPlanBlocks(userId, id, orderedIds, startLabel);
    if (!plan) {
      res.status(400).json({ error: 'Could not reorder blocks for this plan.' });
      return;
    }
    res.json({ plan, streak: await req.store!.getStreakSummary(userId) });
  });

  app.post('/api/plans/:id/shift-now', requireAuth, async (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid plan id' });
      return;
    }
    const body = req.body as { startLabel?: unknown };
    const startLabel = typeof body.startLabel === 'string' ? body.startLabel : undefined;
    const plan = await req.store!.shiftPlanToNow(userId, id, startLabel);
    if (!plan) {
      res.status(404).json({ error: 'Plan not found' });
      return;
    }
    res.json({ plan, streak: await req.store!.getStreakSummary(userId) });
  });

  app.post('/api/plans/:id/repace', requireAuth, async (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const store = req.store!;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid plan id' });
      return;
    }
    const body = req.body as { energy?: unknown; startLabel?: unknown };
    const targetEnergy: EnergyLevel =
      body.energy === 'low' || body.energy === 'high' ? body.energy : 'medium';
    const existing = await store.getPlanById(id, userId);
    if (!existing) {
      res.status(404).json({ error: 'Plan not found' });
      return;
    }
    const unfinished = existing.blocks.filter((b) => !b.done);
    if (unfinished.length === 0) {
      res.status(400).json({ error: 'All blocks in this plan are already completed.' });
      return;
    }

    const startLabel = typeof body.startLabel === 'string' ? body.startLabel : undefined;
    const repaced = repaceRemainingBlocks(unfinished, targetEnergy, startLabel);
    const plan = await store.replaceUnfinishedBlocks(userId, id, {
      energy: targetEnergy,
      strategyNote: repaced.strategyNote,
      blocks: repaced.blocks,
    });
    res.json({ plan, streak: await store.getStreakSummary(userId) });
  });

  app.patch('/api/blocks/:id', requireAuth, async (req: AuthedRequest, res) => {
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
      recalculateFromNow?: unknown;
      nowLabel?: unknown;
    };
    const updated = await req.store!.updateBlock(userId, id, {
      done: typeof body.done === 'boolean' ? body.done : undefined,
      completedMinutes:
        typeof body.completedMinutes === 'number' ? body.completedMinutes : undefined,
      title: typeof body.title === 'string' ? body.title : undefined,
      durationMinutes:
        typeof body.durationMinutes === 'number' ? body.durationMinutes : undefined,
      recalculateFromNow:
        typeof body.recalculateFromNow === 'boolean' ? body.recalculateFromNow : undefined,
      nowLabel: typeof body.nowLabel === 'string' ? body.nowLabel : undefined,
    });

    if (!updated) {
      res.status(404).json({ error: 'Block not found' });
      return;
    }
    res.json({
      block: updated.block,
      plan: updated.plan,
      streak: await req.store!.getStreakSummary(userId),
    });
  });

  app.post('/api/plans/:id/blocks', requireAuth, async (req: AuthedRequest, res) => {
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

    const added = await req.store!.addManualBlock(userId, planId, { title, durationMinutes, kind });
    if (!added) {
      res.status(404).json({ error: 'Plan not found' });
      return;
    }
    res.status(201).json({
      block: added.block,
      plan: added.plan,
      streak: await req.store!.getStreakSummary(userId),
    });
  });

  app.delete('/api/blocks/:id', requireAuth, async (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid block id' });
      return;
    }
    const result = await req.store!.deleteBlock(userId, id);
    if (!result.deleted) {
      res.status(404).json({ error: 'Block not found' });
      return;
    }
    res.json({ ok: true, plan: result.plan, streak: await req.store!.getStreakSummary(userId) });
  });

  app.get('/api/thoughts', requireAuth, async (req: AuthedRequest, res) => {
    res.json({ thoughts: await req.store!.listParkedThoughts(req.user!.id) });
  });

  app.post('/api/thoughts', requireAuth, async (req: AuthedRequest, res) => {
    const body = req.body as { text?: unknown };
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (text.length < 2 || text.length > 200) {
      res.status(400).json({ error: 'Enter a short thought between 2 and 200 characters.' });
      return;
    }
    const thought = await req.store!.addParkedThought(req.user!.id, text);
    res.status(201).json({ thought });
  });

  app.delete('/api/thoughts/:id', requireAuth, async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid thought id' });
      return;
    }
    const deleted = await req.store!.deleteParkedThought(req.user!.id, id);
    if (!deleted) {
      res.status(404).json({ error: 'Thought not found' });
      return;
    }
    res.json({ ok: true });
  });

  const distDir = path.join(process.cwd(), 'dist');
  if (!process.env.VERCEL && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[Pace API Error]', err);
    if (res.headersSent) return;
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });

  return { app, db };
}
