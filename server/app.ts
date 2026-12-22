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
  addManualBlock,
  addParkedThought,
  carryOverPlan,
  createDatabase,
  createUser,
  deleteBlock,
  deleteLater,
  deleteParkedThought,
  deletePlan,
  duplicatePlan,
  findUserById,
  findUserByUsername,
  getLatestPlan,
  getPlanById,
  getStreakSummary,
  getUserPreferences,
  listLater,
  listParkedThoughts,
  listRecentPlans,
  reorderPlanBlocks,
  replaceUnfinishedBlocks,
  savePlan,
  setCredentials,
  shiftPlanToNow,
  updateBlock,
  updatePlanMeta,
  updateUserPreferences,
} from './db.js';
import { isAiGatewayConfigured, runPaceAgent } from './agent.js';
import {
  buildTemplateBlocks,
  generateEnergyPlan,
  repaceRemainingBlocks,
  STARTER_TEMPLATES,
} from './planner.js';
import type { AuthUser, BlockKind, EnergyLevel, ThemeId } from './types.js';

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
      app: 'Pace',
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
      db,
      userId: req.user!.id,
      message,
      history,
      startLabel,
    });
    res.json(result);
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

  app.patch('/api/user/preferences', requireAuth, (req: AuthedRequest, res) => {
    const body = req.body as { theme?: unknown; reduceEffects?: unknown; soundEnabled?: unknown };
    const theme: ThemeId | undefined =
      body.theme === 'mint' || body.theme === 'peach' || body.theme === 'sky' ? body.theme : undefined;
    const preferences = updateUserPreferences(db, req.user!.id, {
      theme,
      reduceEffects: typeof body.reduceEffects === 'boolean' ? body.reduceEffects : undefined,
      soundEnabled: typeof body.soundEnabled === 'boolean' ? body.soundEnabled : undefined,
    });
    res.json({ preferences });
  });

  app.get('/api/templates', requireAuth, (_req, res) => {
    res.json({ templates: STARTER_TEMPLATES });
  });

  app.get('/api/plans/today', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const plan = getLatestPlan(db, userId);
    const streak = getStreakSummary(db, userId);
    const thoughts = listParkedThoughts(db, userId);
    const laterTasks = listLater(db, userId);
    res.json({ plan, streak, thoughts, laterTasks });
  });

  app.post('/api/plans/:id/carry-over', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const id = Number(req.params.id);
    const body = req.body as { keepIds?: unknown; startLabel?: unknown };
    if (!Number.isFinite(id) || !Array.isArray(body.keepIds)) {
      res.status(400).json({ error: 'Provide keepIds to carry over tasks.' });
      return;
    }
    const startLabel = typeof body.startLabel === 'string' ? body.startLabel : undefined;
    const plan = carryOverPlan(db, userId, id, body.keepIds.map(Number), startLabel);
    if (!plan) {
      res.status(404).json({ error: 'Plan not found' });
      return;
    }
    res.json({
      plan,
      streak: getStreakSummary(db, userId),
      laterTasks: listLater(db, userId),
    });
  });

  app.get('/api/later', requireAuth, (req: AuthedRequest, res) => {
    res.json({ tasks: listLater(db, req.user!.id) });
  });

  app.delete('/api/later/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid task id' });
      return;
    }
    deleteLater(db, req.user!.id, id);
    res.json({ ok: true });
  });

  app.get('/api/plans', requireAuth, (req: AuthedRequest, res) => {
    const plans = listRecentPlans(db, req.user!.id, 20);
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

  app.post('/api/plans/template', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const body = req.body as { templateId?: unknown; startLabel?: unknown };
    const templateId = typeof body.templateId === 'string' ? body.templateId : '';
    const template = STARTER_TEMPLATES.find((t) => t.id === templateId);
    if (!template) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }

    const startLabel = typeof body.startLabel === 'string' ? body.startLabel : undefined;
    const blocks = buildTemplateBlocks(template, startLabel);
    const plan = savePlan(db, userId, {
      title: template.title,
      brainDump: template.brainDump,
      energy: template.energy,
      availableMinutes: template.availableMinutes,
      provider: 'local',
      strategyNote: template.strategyNote,
      blocks,
    });

    res.status(201).json({ plan, streak: getStreakSummary(db, userId) });
  });

  app.patch('/api/plans/:id', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid plan id' });
      return;
    }
    const body = req.body as { isPinned?: unknown; title?: unknown };
    const plan = updatePlanMeta(db, userId, id, {
      isPinned: typeof body.isPinned === 'boolean' ? body.isPinned : undefined,
      title: typeof body.title === 'string' ? body.title : undefined,
    });
    if (!plan) {
      res.status(404).json({ error: 'Plan not found' });
      return;
    }
    res.json({ plan });
  });

  app.post('/api/plans/:id/duplicate', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid plan id' });
      return;
    }
    const body = req.body as { useToday?: unknown; startLabel?: unknown };
    const useToday = Boolean(body.useToday);
    const startLabel = typeof body.startLabel === 'string' ? body.startLabel : undefined;
    const plan = duplicatePlan(db, userId, id, {
      resetDone: true,
      startLabel,
      titleSuffix: useToday ? '' : ' (copy)',
    });
    if (!plan) {
      res.status(404).json({ error: 'Plan not found' });
      return;
    }
    res.status(201).json({ plan, streak: getStreakSummary(db, userId) });
  });

  app.delete('/api/plans/:id', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid plan id' });
      return;
    }
    const deleted = deletePlan(db, userId, id);
    if (!deleted) {
      res.status(404).json({ error: 'Plan not found' });
      return;
    }
    res.json({ ok: true, streak: getStreakSummary(db, userId) });
  });

  app.post('/api/plans/:id/reorder', requireAuth, (req: AuthedRequest, res) => {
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
    const plan = reorderPlanBlocks(db, userId, id, orderedIds, startLabel);
    if (!plan) {
      res.status(400).json({ error: 'Could not reorder blocks for this plan.' });
      return;
    }
    res.json({ plan, streak: getStreakSummary(db, userId) });
  });

  app.post('/api/plans/:id/shift-now', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid plan id' });
      return;
    }
    const body = req.body as { startLabel?: unknown };
    const startLabel = typeof body.startLabel === 'string' ? body.startLabel : undefined;
    const plan = shiftPlanToNow(db, userId, id, startLabel);
    if (!plan) {
      res.status(404).json({ error: 'Plan not found' });
      return;
    }
    res.json({ plan, streak: getStreakSummary(db, userId) });
  });

  app.post('/api/plans/:id/repace', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid plan id' });
      return;
    }
    const body = req.body as { energy?: unknown; startLabel?: unknown };
    const targetEnergy: EnergyLevel =
      body.energy === 'low' || body.energy === 'high' ? body.energy : 'medium';
    const existing = getPlanById(db, id, userId);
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
    const plan = replaceUnfinishedBlocks(db, userId, id, {
      energy: targetEnergy,
      strategyNote: repaced.strategyNote,
      blocks: repaced.blocks,
    });
    res.json({ plan, streak: getStreakSummary(db, userId) });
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
      recalculateFromNow?: unknown;
      nowLabel?: unknown;
    };
    const updated = updateBlock(db, userId, id, {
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
    res.json({ block: updated.block, plan: updated.plan, streak: getStreakSummary(db, userId) });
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

    const added = addManualBlock(db, userId, planId, { title, durationMinutes, kind });
    if (!added) {
      res.status(404).json({ error: 'Plan not found' });
      return;
    }
    res.status(201).json({ block: added.block, plan: added.plan, streak: getStreakSummary(db, userId) });
  });

  app.delete('/api/blocks/:id', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid block id' });
      return;
    }
    const result = deleteBlock(db, userId, id);
    if (!result.deleted) {
      res.status(404).json({ error: 'Block not found' });
      return;
    }
    res.json({ ok: true, plan: result.plan, streak: getStreakSummary(db, userId) });
  });

  app.get('/api/thoughts', requireAuth, (req: AuthedRequest, res) => {
    res.json({ thoughts: listParkedThoughts(db, req.user!.id) });
  });

  app.post('/api/thoughts', requireAuth, (req: AuthedRequest, res) => {
    const body = req.body as { text?: unknown };
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (text.length < 2 || text.length > 200) {
      res.status(400).json({ error: 'Enter a short thought between 2 and 200 characters.' });
      return;
    }
    const thought = addParkedThought(db, req.user!.id, text);
    res.status(201).json({ thought });
  });

  app.delete('/api/thoughts/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid thought id' });
      return;
    }
    const deleted = deleteParkedThought(db, req.user!.id, id);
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

  return { app, db };
}
