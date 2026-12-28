import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../server/app.js';
import { createDatabase, createUser, formatClock, localIsoDate } from '../server/db.js';
import { hashPassword } from '../server/auth.js';
import { createSqliteStore } from '../server/store.js';
import { deriveInitialDisplayName } from '../server/supabase.js';

describe('Pace API & Auth', () => {
  it('blocks unauthenticated access to plans', async () => {
    const { app, db } = createApp(':memory:');
    try {
      const res = await request(app).get('/api/plans/today');
      expect(res.status).toBe(401);
    } finally {
      db.close();
    }
  });

  it('enforces password rules, seeds local-time starter plan & accurate weekday streak', async () => {
    const { app, db } = createApp(':memory:');
    try {
      const weak = await request(app)
        .post('/api/auth/register')
        .send({ username: 'Michael', password: 'password' });
      expect(weak.status).toBe(400);

      const agent = request.agent(app);
      const reg = await agent
        .post('/api/auth/register')
        .send({ username: 'Michael', password: 'Focus2026' });
      expect(reg.status).toBe(201);
      expect(reg.body.user.username).toBe('Michael');
      expect(typeof reg.body.recoveryCode).toBe('string');
      expect(reg.body.recoveryCode.length).toBeGreaterThanOrEqual(20);
      const initialRecoveryCode = reg.body.recoveryCode as string;

      const dup = await request(app)
        .post('/api/auth/register')
        .send({ username: 'michael', password: 'Focus2026' });
      expect(dup.status).toBe(409);

      const today = await agent.get('/api/plans/today');
      expect(today.status).toBe(200);
      expect(today.body.plan.blocks.length).toBeGreaterThanOrEqual(3);

      // Starter block uses current local clock (not hardcoded 1:00 PM)
      const nowLabel = formatClock(new Date());
      expect(today.body.plan.blocks[0].startLabel).toBe(nowLabel);

      // Streak weekDots highlights real local today weekday
      const dots = today.body.streak.weekDots as Array<{ label: string; date: string; isToday: boolean }>;
      const todayDot = dots.find((d) => d.isToday);
      expect(todayDot).toBeTruthy();
      expect(todayDot!.date).toBe(localIsoDate(new Date()));
      const expectedLetter = ['S', 'M', 'T', 'W', 'T', 'F', 'S'][new Date().getDay()];
      expect(todayDot!.label).toBe(expectedLetter);

      // Preferences persistence
      const prefRes = await agent
        .patch('/api/user/preferences')
        .send({ theme: 'peach', reduceEffects: true, soundEnabled: false });
      expect(prefRes.status).toBe(200);
      expect(prefRes.body.preferences).toEqual({
        theme: 'peach',
        reduceEffects: true,
        soundEnabled: false,
      });

      const meRes = await agent.get('/api/auth/me');
      expect(meRes.status).toBe(200);
      expect(meRes.body.user.preferences.theme).toBe('peach');

      // Generate an 8h plan starting at 9:00 AM
      const gen = await agent
        .post('/api/plans/generate')
        .send({
          brainDump: 'Review SQL joins, reply to advisor email, write API tests',
          energy: 'medium',
          availableMinutes: 480,
          startLabel: '9:00 AM',
        });
      expect(gen.status).toBe(201);
      expect(gen.body.plan.availableMinutes).toBe(480);
      const planId = gen.body.plan.id as number;
      const blocks = gen.body.plan.blocks as Array<{ id: number; startLabel: string; endLabel: string; durationMinutes: number }>;

      // Editing block duration cascades timestamps to subsequent blocks
      const patch = await agent
        .patch(`/api/blocks/${blocks[0].id}`)
        .send({ durationMinutes: 30, title: 'Updated first step' });
      expect(patch.status).toBe(200);
      expect(patch.body.block.title).toBe('Updated first step');
      expect(patch.body.plan.blocks[0].endLabel).toBe('9:30 AM');
      expect(patch.body.plan.blocks[1].startLabel).toBe('9:30 AM');

      // Reorder first two blocks and verify timestamps recalculate
      const swappedIds = [blocks[1].id, blocks[0].id, ...blocks.slice(2).map((b) => b.id)];
      const reordered = await agent
        .post(`/api/plans/${planId}/reorder`)
        .send({ blockIds: swappedIds, startLabel: '9:00 AM' });
      expect(reordered.status).toBe(200);
      expect(reordered.body.plan.blocks[0].id).toBe(blocks[1].id);
      expect(reordered.body.plan.blocks[0].startLabel).toBe('9:00 AM');

      // Complete first block, then Shift to now & Re-pace — completed block stays intact
      const doneRes = await agent
        .patch(`/api/blocks/${blocks[1].id}`)
        .send({ done: true });
      expect(doneRes.status).toBe(200);
      expect(doneRes.body.block.done).toBe(true);

      const shifted = await agent
        .post(`/api/plans/${planId}/shift-now`)
        .send({ startLabel: '2:00 PM' });
      expect(shifted.status).toBe(200);
      expect(shifted.body.plan.blocks[0].done).toBe(true);
      expect(shifted.body.plan.blocks[1].startLabel).toBe('2:00 PM');

      const repaced = await agent
        .post(`/api/plans/${planId}/repace`)
        .send({ energy: 'low', startLabel: '3:00 PM' });
      expect(repaced.status).toBe(200);
      expect(repaced.body.plan.energy).toBe('low');
      expect(repaced.body.plan.blocks[0].done).toBe(true);
      expect(repaced.body.plan.blocks[1].startLabel).toBe('3:00 PM');

      // Add & delete manual block
      const add = await agent
        .post(`/api/plans/${planId}/blocks`)
        .send({ title: 'Push final commit', durationMinutes: 10, kind: 'focus' });
      expect(add.status).toBe(201);
      const del = await agent.delete(`/api/blocks/${add.body.block.id}`);
      expect(del.status).toBe(200);
      expect(del.body.ok).toBe(true);

      // Parked thoughts CRUD
      const thoughtRes = await agent
        .post('/api/thoughts')
        .send({ text: 'Email Prof. Santos about lab' });
      expect(thoughtRes.status).toBe(201);
      const thoughtsList = await agent.get('/api/thoughts');
      expect(thoughtsList.body.thoughts).toHaveLength(1);
      const delThought = await agent.delete(`/api/thoughts/${thoughtRes.body.thought.id}`);
      expect(delThought.status).toBe(200);

      // Templates & Saved Plans actions (use template, pin, duplicate, delete)
      const tplList = await agent.get('/api/templates');
      expect(tplList.body.templates).toHaveLength(3);

      const fromTpl = await agent
        .post('/api/plans/template')
        .send({ templateId: 'gentle-reset', startLabel: '4:00 PM' });
      expect(fromTpl.status).toBe(201);
      const tplPlanId = fromTpl.body.plan.id as number;
      expect(fromTpl.body.plan.blocks[0].startLabel).toBe('4:00 PM');

      const pinned = await agent
        .patch(`/api/plans/${tplPlanId}`)
        .send({ isPinned: true });
      expect(pinned.status).toBe(200);
      expect(pinned.body.plan.isPinned).toBe(true);

      const dupPlan = await agent
        .post(`/api/plans/${tplPlanId}/duplicate`)
        .send({ useToday: false, startLabel: '5:00 PM' });
      expect(dupPlan.status).toBe(201);
      expect(dupPlan.body.plan.title).toContain('(copy)');

      const delPlan = await agent.delete(`/api/plans/${dupPlan.body.plan.id}`);
      expect(delPlan.status).toBe(200);

      // Carry-over unfinished blocks + Later list CRUD
      const carryBlocks = fromTpl.body.plan.blocks as Array<{ id: number; title: string }>;
      const carryRes = await agent
        .post(`/api/plans/${tplPlanId}/carry-over`)
        .send({ keepIds: [carryBlocks[0].id], startLabel: '6:00 PM' });
      expect(carryRes.status).toBe(200);
      expect(carryRes.body.plan.blocks).toHaveLength(1);
      expect(carryRes.body.plan.blocks[0].startLabel).toBe('6:00 PM');
      expect(carryRes.body.laterTasks.length).toBe(carryBlocks.length - 1);

      const laterList = await agent.get('/api/later');
      expect(laterList.status).toBe(200);
      expect(laterList.body.tasks.length).toBe(carryBlocks.length - 1);
      const delLater = await agent.delete(`/api/later/${laterList.body.tasks[0].id}`);
      expect(delLater.status).toBe(200);

      // Logout + Login verification
      await agent.post('/api/auth/logout');
      const afterLogout = await agent.get('/api/plans/today');
      expect(afterLogout.status).toBe(401);

      const badLogin = await agent
        .post('/api/auth/login')
        .send({ username: 'Michael', password: 'WrongPassword1' });
      expect(badLogin.status).toBe(401);

      const goodLogin = await agent
        .post('/api/auth/login')
        .send({ username: 'Michael', password: 'Focus2026' });
      expect(goodLogin.status).toBe(200);
      expect(goodLogin.body.user.username).toBe('Michael');

      // Rotate recovery code while signed in, then reset password
      const rotated = await agent.post('/api/auth/recovery-code');
      expect(rotated.status).toBe(200);
      const freshCode = rotated.body.recoveryCode as string;
      expect(freshCode).not.toBe(initialRecoveryCode);

      await agent.post('/api/auth/logout');
      const resetRes = await agent
        .post('/api/auth/reset')
        .send({ username: 'Michael', recoveryCode: freshCode, newPassword: 'NewFocus2026' });
      expect(resetRes.status).toBe(200);
      expect(resetRes.body.user.username).toBe('Michael');
      expect(typeof resetRes.body.recoveryCode).toBe('string');

      await agent.post('/api/auth/logout');
      const relogin = await agent
        .post('/api/auth/login')
        .send({ username: 'Michael', password: 'NewFocus2026' });
      expect(relogin.status).toBe(200);
    } finally {
      db.close();
    }
  });
});

describe('Pace Supabase Auth & Protected Routes', () => {
  it('enforces Bearer JWT auth, bootstraps profile once, and disables local password routes', async () => {
    const testDb = createDatabase(':memory:');
    const baseStore = createSqliteStore(testDb);
    const localUser = createUser(testDb, 'MockSeed', hashPassword('Focus2026'));
    const uuidToLocalId = new Map<string, number>();
    let ensureCalls = 0;

    const { app } = createApp({
      supabaseAuth: {
        verifyToken: async (token) => {
          if (token !== 'valid-token') return null;
          return {
            userId: '11111111-1111-4111-8111-111111111111',
            email: 'michael@example.com',
            displayName: 'Michael',
          };
        },
        createStore: () => ({
          ...baseStore,
          async ensureProfile(userId, defaultUsername) {
            ensureCalls += 1;
            const key = String(userId);
            const mapped = uuidToLocalId.get(key) ?? Number(localUser.id);
            uuidToLocalId.set(key, mapped);
            const user = await baseStore.ensureProfile(mapped, defaultUsername);
            return { ...user, id: mapped };
          },
          getUserPreferences: (userId) => baseStore.getUserPreferences(uuidToLocalId.get(String(userId)) ?? userId),
          updateUserPreferences: (userId, patch) => baseStore.updateUserPreferences(uuidToLocalId.get(String(userId)) ?? userId, patch),
          getLatestPlan: (userId) => baseStore.getLatestPlan(uuidToLocalId.get(String(userId)) ?? userId),
          getPlanById: (planId, userId) => baseStore.getPlanById(planId, uuidToLocalId.get(String(userId)) ?? userId),
          listRecentPlans: (userId, limit) => baseStore.listRecentPlans(uuidToLocalId.get(String(userId)) ?? userId, limit),
          savePlan: (userId, input) => baseStore.savePlan(uuidToLocalId.get(String(userId)) ?? userId, input),
          shiftPlanToNow: (userId, planId, startLabel) => baseStore.shiftPlanToNow(uuidToLocalId.get(String(userId)) ?? userId, planId, startLabel),
          reorderPlanBlocks: (userId, planId, ids, startLabel) => baseStore.reorderPlanBlocks(uuidToLocalId.get(String(userId)) ?? userId, planId, ids, startLabel),
          replaceUnfinishedBlocks: (userId, planId, input) => baseStore.replaceUnfinishedBlocks(uuidToLocalId.get(String(userId)) ?? userId, planId, input),
          updatePlanMeta: (userId, planId, patch) => baseStore.updatePlanMeta(uuidToLocalId.get(String(userId)) ?? userId, planId, patch),
          duplicatePlan: (userId, planId, opts) => baseStore.duplicatePlan(uuidToLocalId.get(String(userId)) ?? userId, planId, opts),
          deletePlan: (userId, planId) => baseStore.deletePlan(uuidToLocalId.get(String(userId)) ?? userId, planId),
          updateBlock: (userId, blockId, patch) => baseStore.updateBlock(uuidToLocalId.get(String(userId)) ?? userId, blockId, patch),
          addManualBlock: (userId, planId, input) => baseStore.addManualBlock(uuidToLocalId.get(String(userId)) ?? userId, planId, input),
          deleteBlock: (userId, blockId) => baseStore.deleteBlock(uuidToLocalId.get(String(userId)) ?? userId, blockId),
          listParkedThoughts: (userId) => baseStore.listParkedThoughts(uuidToLocalId.get(String(userId)) ?? userId),
          addParkedThought: (userId, text) => baseStore.addParkedThought(uuidToLocalId.get(String(userId)) ?? userId, text),
          deleteParkedThought: (userId, thoughtId) => baseStore.deleteParkedThought(uuidToLocalId.get(String(userId)) ?? userId, thoughtId),
          listLater: (userId) => baseStore.listLater(uuidToLocalId.get(String(userId)) ?? userId),
          deleteLater: (userId, id) => baseStore.deleteLater(uuidToLocalId.get(String(userId)) ?? userId, id),
          carryOverPlan: (userId, planId, keepIds, startLabel) => baseStore.carryOverPlan(uuidToLocalId.get(String(userId)) ?? userId, planId, keepIds, startLabel),
          getStreakSummary: (userId) => baseStore.getStreakSummary(uuidToLocalId.get(String(userId)) ?? userId),
        }),
      },
    });

    try {
      const health = await request(app).get('/api/health');
      expect(health.status).toBe(200);
      expect(health.body.authProvider).toBe('supabase');
      expect(health.body.storage).toBe('supabase');

      // Missing Bearer token -> 401
      expect((await request(app).get('/api/auth/me')).status).toBe(401);
      expect((await request(app).get('/api/plans/today')).status).toBe(401);
      expect(
        (await request(app).post('/api/plans/generate').send({ brainDump: 'Test task' })).status
      ).toBe(401);
      expect(
        (await request(app).post('/api/agent/chat').send({ message: 'What next?' })).status
      ).toBe(401);

      // Invalid Bearer token -> 401
      expect(
        (await request(app).get('/api/plans/today').set('Authorization', 'Bearer bad-token')).status
      ).toBe(401);

      // Valid Bearer token works across protected endpoints without duplicating starter plans
      const me1 = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer valid-token');
      expect(me1.status).toBe(200);
      expect(me1.body.user.email).toBe('michael@example.com');
      expect(me1.body.authProvider).toBe('supabase');

      const me2 = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer valid-token');
      expect(me2.status).toBe(200);
      expect(ensureCalls).toBe(2);

      const plansBefore = await request(app)
        .get('/api/plans')
        .set('Authorization', 'Bearer valid-token');
      expect(plansBefore.status).toBe(200);
      expect(plansBefore.body.plans).toHaveLength(1);

      const today = await request(app)
        .get('/api/plans/today')
        .set('Authorization', 'Bearer valid-token');
      expect(today.status).toBe(200);
      expect(today.body.plan.blocks.length).toBeGreaterThanOrEqual(3);

      const gen = await request(app)
        .post('/api/plans/generate')
        .set('Authorization', 'Bearer valid-token')
        .send({ brainDump: 'Study Postgres RLS and test auth', energy: 'medium', availableMinutes: 60 });
      expect(gen.status).toBe(201);

      const blockId = gen.body.plan.blocks[0].id as number;
      const patch = await request(app)
        .patch(`/api/blocks/${blockId}`)
        .set('Authorization', 'Bearer valid-token')
        .send({ done: true });
      expect(patch.status).toBe(200);
      expect(patch.body.block.done).toBe(true);

      const chat = await request(app)
        .post('/api/agent/chat')
        .set('Authorization', 'Bearer valid-token')
        .send({ message: 'What should I do next?' });
      expect(chat.status).toBe(200);
      expect(chat.body.reply).toMatch(/Next up is/i);

      // Local password routes disabled under Supabase Auth
      expect(
        (await request(app).post('/api/auth/login').send({ username: 'a', password: 'b' })).status
      ).toBe(400);
      expect(
        (await request(app).post('/api/auth/register').send({ username: 'a', password: 'b' })).status
      ).toBe(400);
    } finally {
      testDb.close();
    }
  });
});

describe('deriveInitialDisplayName', () => {
  it('prefers metadata username over other profile fields and email', () => {
    expect(
      deriveInitialDisplayName({
        user_metadata: {
          username: '  MichaelJS  ',
          full_name: 'Michael Surbano',
          name: 'Mike S.',
          given_name: 'Michael',
        },
        email: 'michael@example.com',
      })
    ).toBe('MichaelJS');
  });

  it('falls back through full_name, name, and given_name in order', () => {
    expect(
      deriveInitialDisplayName({
        user_metadata: {
          username: ' ',
          full_name: 'Michael Surbano',
          name: 'Mike S.',
          given_name: 'Michael',
        },
        email: 'michael@example.com',
      })
    ).toBe('Michael Surbano');

    expect(
      deriveInitialDisplayName({
        user_metadata: {
          username: 'M',
          full_name: 'X',
          name: '  Marites Cruz  ',
          given_name: 'Marites',
        },
        email: 'marites@example.com',
      })
    ).toBe('Marites Cruz');

    expect(
      deriveInitialDisplayName({
        user_metadata: {
          given_name: 'Jun',
        },
        email: 'jun.reyes@example.com',
      })
    ).toBe('Jun');
  });

  it('falls back to email local-part when metadata names are absent or too short', () => {
    expect(
      deriveInitialDisplayName({
        user_metadata: {
          username: '',
          full_name: 'a',
        },
        email: '  rafael.santos@example.com  ',
      })
    ).toBe('rafael.santos');
  });

  it('returns Friend when all candidate names are empty or shorter than 2 chars', () => {
    expect(deriveInitialDisplayName({})).toBe('Friend');
    expect(
      deriveInitialDisplayName({
        user_metadata: {
          username: ' ',
          full_name: 'Z',
          name: '',
          given_name: '  q  ',
        },
        email: 'x@example.com',
      })
    ).toBe('Friend');
  });

  it('truncates long names and email local-parts to 40 characters', () => {
    const longName = `  ${'A'.repeat(55)}  `;
    expect(
      deriveInitialDisplayName({
        user_metadata: { full_name: longName },
      })
    ).toBe('A'.repeat(40));

    expect(
      deriveInitialDisplayName({
        email: `${'b'.repeat(50)}@example.com`,
      })
    ).toBe('b'.repeat(40));
  });
});
