import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type Express } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import {
  addManualBlock,
  createDatabase,
  deleteBlock,
  getLatestPlan,
  getPlanById,
  getStreakSummary,
  listRecentPlans,
  savePlan,
  updateBlock,
} from './db.js';
import { generateEnergyPlan } from './planner.js';
import type { BlockKind, EnergyLevel } from './types.js';

export function createApp(dbPath?: string): { app: Express; db: DatabaseSync } {
  const db = createDatabase(dbPath);
  const app = express();

  app.use(cors());
  app.use(express.json());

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

  app.get('/api/plans/today', (_req, res) => {
    const plan = getLatestPlan(db);
    const streak = getStreakSummary(db);
    res.json({ plan, streak });
  });

  app.get('/api/plans', (_req, res) => {
    const plans = listRecentPlans(db, 8);
    res.json({ plans });
  });

  app.get('/api/plans/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid plan id' });
      return;
    }
    const plan = getPlanById(db, id);
    if (!plan) {
      res.status(404).json({ error: 'Plan not found' });
      return;
    }
    res.json({ plan, streak: getStreakSummary(db) });
  });

  app.post('/api/plans/generate', async (req, res) => {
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
      20,
      Math.min(240, Math.round(Number(body.availableMinutes) || 60))
    );
    const startLabel = typeof body.startLabel === 'string' ? body.startLabel : undefined;

    const generated = await generateEnergyPlan({
      brainDump,
      energy,
      availableMinutes,
      startLabel,
    });

    const plan = savePlan(db, {
      title: generated.title,
      brainDump,
      energy,
      availableMinutes,
      provider: generated.provider,
      strategyNote: generated.strategyNote,
      blocks: generated.blocks,
    });

    res.status(201).json({ plan, streak: getStreakSummary(db) });
  });

  app.patch('/api/blocks/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid block id' });
      return;
    }
    const body = req.body as { done?: unknown; completedMinutes?: unknown; title?: unknown };
    const updated = updateBlock(db, id, {
      done: typeof body.done === 'boolean' ? body.done : undefined,
      completedMinutes:
        typeof body.completedMinutes === 'number' ? body.completedMinutes : undefined,
      title: typeof body.title === 'string' ? body.title : undefined,
    });

    if (!updated) {
      res.status(404).json({ error: 'Block not found' });
      return;
    }
    res.json({ block: updated, streak: getStreakSummary(db) });
  });

  app.post('/api/plans/:id/blocks', (req, res) => {
    const planId = Number(req.params.id);
    const body = req.body as { title?: unknown; durationMinutes?: unknown; kind?: unknown };
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!Number.isFinite(planId) || title.length < 2) {
      res.status(400).json({ error: 'Block title must be at least 2 characters.' });
      return;
    }
    const durationMinutes = Math.max(
      5,
      Math.min(60, Math.round(Number(body.durationMinutes) || 15))
    );
    const kind: BlockKind =
      body.kind === 'warmup' || body.kind === 'break' ? body.kind : 'focus';

    const block = addManualBlock(db, planId, { title, durationMinutes, kind });
    if (!block) {
      res.status(404).json({ error: 'Plan not found' });
      return;
    }
    res.status(201).json({ block, streak: getStreakSummary(db) });
  });

  app.delete('/api/blocks/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid block id' });
      return;
    }
    const deleted = deleteBlock(db, id);
    if (!deleted) {
      res.status(404).json({ error: 'Block not found' });
      return;
    }
    res.json({ ok: true, streak: getStreakSummary(db) });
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
