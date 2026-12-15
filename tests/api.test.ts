import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../server/app.js';

describe('FocusPulse API & Auth', () => {
  it('blocks unauthenticated access to plans', async () => {
    const { app, db } = createApp(':memory:');
    try {
      const res = await request(app).get('/api/plans/today');
      expect(res.status).toBe(401);
    } finally {
      db.close();
    }
  });

  it('enforces password rules on register, logs in, and manages 8h-capped plans', async () => {
    const { app, db } = createApp(':memory:');
    try {
      // Weak password (no capital letter or number, too short)
      const weak = await request(app)
        .post('/api/auth/register')
        .send({ username: 'Michael', password: 'password' });
      expect(weak.status).toBe(400);

      // Valid registration (8+ chars, letters, capital letter, number)
      const agent = request.agent(app);
      const reg = await agent
        .post('/api/auth/register')
        .send({ username: 'Michael', password: 'Focus2026' });
      expect(reg.status).toBe(201);
      expect(reg.body.user.username).toBe('Michael');

      // Duplicate username rejected
      const dup = await request(app)
        .post('/api/auth/register')
        .send({ username: 'michael', password: 'Focus2026' });
      expect(dup.status).toBe(409);

      // Starter plan seeded for newly registered user
      const today = await agent.get('/api/plans/today');
      expect(today.status).toBe(200);
      expect(today.body.plan.blocks.length).toBeGreaterThanOrEqual(3);

      // Generate a 480-minute (8h) plan
      const gen = await agent
        .post('/api/plans/generate')
        .send({
          brainDump: 'Review SQL joins, reply to advisor email, write API tests',
          energy: 'medium',
          availableMinutes: 480,
        });

      expect(gen.status).toBe(201);
      expect(gen.body.plan.availableMinutes).toBe(480);
      const planId = gen.body.plan.id as number;
      const firstBlockId = gen.body.plan.blocks[0].id as number;

      // Adjust timer duration up to 8 hours (480m) and mark done
      const patch = await agent
        .patch(`/api/blocks/${firstBlockId}`)
        .send({ durationMinutes: 180, done: true });
      expect(patch.status).toBe(200);
      expect(patch.body.block.durationMinutes).toBe(180);
      expect(patch.body.block.done).toBe(true);

      const add = await agent
        .post(`/api/plans/${planId}/blocks`)
        .send({ title: 'Push final commit', durationMinutes: 10 });
      expect(add.status).toBe(201);
      const addedId = add.body.block.id as number;

      const del = await agent.delete(`/api/blocks/${addedId}`);
      expect(del.status).toBe(200);
      expect(del.body.ok).toBe(true);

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
    } finally {
      db.close();
    }
  });
});
