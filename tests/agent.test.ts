import { MockLanguageModelV4 } from 'ai/test';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { runPaceAgent } from '../server/agent.js';
import { createApp } from '../server/app.js';
import { createUser, getLatestPlan, updateBlock } from '../server/db.js';
import { hashPassword } from '../server/auth.js';

describe('Pace Coach AI Agent', () => {
  it('requires authentication and validates message length on POST /api/agent/chat', async () => {
    const { app, db } = createApp(':memory:');
    try {
      const unauth = await request(app)
        .post('/api/agent/chat')
        .send({ message: 'What should I do next?' });
      expect(unauth.status).toBe(401);

      const agent = request.agent(app);
      await agent.post('/api/auth/register').send({ username: 'CoachUser', password: 'Password1' });

      const tooShort = await agent.post('/api/agent/chat').send({ message: '!' });
      expect(tooShort.status).toBe(400);
    } finally {
      db.close();
    }
  });

  it('executes local fallback actions (add break, shift, re-pace, park thought, next up)', async () => {
    const { app, db } = createApp(':memory:');
    try {
      const agent = request.agent(app);
      await agent.post('/api/auth/register').send({ username: 'LocalCoach', password: 'Password1' });

      // 1. Add a 10m break
      const addRes = await agent
        .post('/api/agent/chat')
        .send({ message: 'Add a 10m stretch break', startLabel: '9:00 AM' });
      expect(addRes.status).toBe(200);
      expect(addRes.body.mode).toBe('local');
      expect(addRes.body.actions[0].tool).toBe('addBlock');
      const addedBlock = addRes.body.plan.blocks[addRes.body.plan.blocks.length - 1];
      expect(addedBlock.kind).toBe('break');
      expect(addedBlock.durationMinutes).toBe(10);

      // Mark first block done before re-pacing
      const firstBlockId = addRes.body.plan.blocks[0].id as number;
      await agent.patch(`/api/blocks/${firstBlockId}`).send({ done: true });

      // 2. Shift schedule to now
      const shiftRes = await agent
        .post('/api/agent/chat')
        .send({ message: 'Shift my schedule to now', startLabel: '11:30 AM' });
      expect(shiftRes.status).toBe(200);
      expect(shiftRes.body.actions[0].tool).toBe('shiftScheduleToNow');
      expect(shiftRes.body.plan.blocks[0].done).toBe(true);
      expect(shiftRes.body.plan.blocks[1].startLabel).toBe('11:30 AM');

      // 3. Re-pace to low energy (completed block stays done)
      const repaceRes = await agent
        .post('/api/agent/chat')
        .send({ message: "I'm tired — re-pace to low energy", startLabel: '1:00 PM' });
      expect(repaceRes.status).toBe(200);
      expect(repaceRes.body.actions[0].tool).toBe('repaceRemaining');
      expect(repaceRes.body.plan.energy).toBe('low');
      expect(repaceRes.body.plan.blocks[0].done).toBe(true);

      // 4. Park a thought
      const parkRes = await agent
        .post('/api/agent/chat')
        .send({ message: 'Park: Reply to thesis adviser' });
      expect(parkRes.status).toBe(200);
      expect(parkRes.body.actions[0].tool).toBe('parkThought');
      expect(parkRes.body.thoughts).toHaveLength(1);
      expect(parkRes.body.thoughts[0].text).toMatch(/thesis adviser/i);

      // 5. Status / what's next
      const nextRes = await agent
        .post('/api/agent/chat')
        .send({ message: 'What should I do next?' });
      expect(nextRes.status).toBe(200);
      expect(nextRes.body.reply).toMatch(/Next up is/i);
    } finally {
      db.close();
    }
  });

  it('runs the Vercel AI SDK ToolLoopAgent tool-calling loop with MockLanguageModelV4', async () => {
    const { db } = createApp(':memory:');
    try {
      const user = createUser(db, 'SdkUser', hashPassword('Password1'));
      const initialPlan = getLatestPlan(db, user.id)!;
      updateBlock(db, user.id, initialPlan.blocks[0].id, { done: true });

      let callCount = 0;
      const mockModel = new MockLanguageModelV4({
        doGenerate: async () => {
          callCount += 1;
          if (callCount === 1) {
            return {
              content: [
                {
                  type: 'tool-call',
                  toolCallId: 'tc_1',
                  toolName: 'addBlock',
                  input: JSON.stringify({
                    title: 'Hydrate & stretch',
                    durationMinutes: 5,
                    kind: 'break',
                  }),
                },
              ],
              finishReason: { unified: 'tool-calls', raw: undefined },
              usage: {
                inputTokens: { total: 20, noCache: 20, cacheRead: undefined, cacheWrite: undefined },
                outputTokens: { total: 10, text: 10, reasoning: undefined },
              },
              warnings: [],
            };
          }
          return {
            content: [
              {
                type: 'text',
                text: 'I added a 5-minute Hydrate & stretch break to your flow.',
              },
            ],
            finishReason: { unified: 'stop', raw: undefined },
            usage: {
              inputTokens: { total: 35, noCache: 35, cacheRead: undefined, cacheWrite: undefined },
              outputTokens: { total: 12, text: 12, reasoning: undefined },
            },
            warnings: [],
          };
        },
      });

      const res = await runPaceAgent({
        db,
        userId: user.id,
        message: 'Add a quick 5-minute break',
        startLabel: '10:00 AM',
        modelOverride: mockModel,
      });

      expect(callCount).toBe(2);
      expect(res.mode).toBe('gateway');
      expect(res.reply).toMatch(/5-minute Hydrate & stretch/i);
      expect(res.actions).toHaveLength(1);
      expect(res.actions[0].tool).toBe('addBlock');
      const lastBlock = res.plan!.blocks[res.plan!.blocks.length - 1];
      expect(lastBlock.title).toBe('Hydrate & stretch');
      expect(lastBlock.durationMinutes).toBe(5);
      expect(lastBlock.kind).toBe('break');
    } finally {
      db.close();
    }
  });
});
