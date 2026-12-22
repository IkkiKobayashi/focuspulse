import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../server/app.js';
import { formatClock, localIsoDate } from '../server/db.js';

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
