import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../server/app.js';

describe('FocusPulse API', () => {
  it('returns seeded today plan and streak summary', async () => {
    const { app, db } = createApp(':memory:');
    try {
      const res = await request(app).get('/api/plans/today');
      expect(res.status).toBe(200);
      expect(res.body.plan).toBeTruthy();
      expect(res.body.plan.blocks.length).toBeGreaterThanOrEqual(3);
      expect(res.body.streak.streakDays).toBeGreaterThanOrEqual(1);
    } finally {
      db.close();
    }
  });

  it('generates, toggles, adds, and deletes blocks persistently', async () => {
    const { app, db } = createApp(':memory:');
    try {
      const gen = await request(app)
        .post('/api/plans/generate')
        .send({
          brainDump: 'Review SQL joins, reply to advisor email, write API tests',
          energy: 'medium',
          availableMinutes: 60,
        });

      expect(gen.status).toBe(201);
      expect(gen.body.plan.energy).toBe('medium');
      const planId = gen.body.plan.id as number;
      const firstBlockId = gen.body.plan.blocks[0].id as number;

      const patch = await request(app)
        .patch(`/api/blocks/${firstBlockId}`)
        .send({ done: true });
      expect(patch.status).toBe(200);
      expect(patch.body.block.done).toBe(true);

      const add = await request(app)
        .post(`/api/plans/${planId}/blocks`)
        .send({ title: 'Push final commit', durationMinutes: 10 });
      expect(add.status).toBe(201);
      const addedId = add.body.block.id as number;

      const del = await request(app).delete(`/api/blocks/${addedId}`);
      expect(del.status).toBe(200);
      expect(del.body.ok).toBe(true);
    } finally {
      db.close();
    }
  });
});
