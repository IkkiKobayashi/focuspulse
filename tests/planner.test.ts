import { describe, expect, it } from 'vitest';
import { addMinutesToLabel } from '../server/db.js';
import { buildLocalEnergyPlan } from '../server/planner.js';

describe('FocusPulse energy planner', () => {
  it('front-loads quick wins on low energy and fits within available minutes', () => {
    const result = buildLocalEnergyPlan({
      brainDump: 'Build full authentication module, reply to team chat, clean downloads folder',
      energy: 'low',
      availableMinutes: 45,
      startLabel: '8:00 PM',
    });

    expect(result.blocks.length).toBeGreaterThan(0);
    const total = result.blocks.reduce((sum, b) => sum + b.durationMinutes, 0);
    expect(total).toBeLessThanOrEqual(45);
    expect(result.blocks[0].kind).toBe('warmup');
    expect(result.blocks[0].startLabel).toBe('8:00 PM');
  });

  it('front-loads deep work sprints when energy is high', () => {
    const result = buildLocalEnergyPlan({
      brainDump: 'Reply to instructor email, refactor REST endpoints and unit tests',
      energy: 'high',
      availableMinutes: 90,
      startLabel: '9:00 AM',
    });

    expect(result.blocks[0].kind).toBe('focus');
    expect(result.blocks[0].durationMinutes).toBe(25);
    expect(result.blocks[0].startLabel).toBe('9:00 AM');
    expect(result.blocks[0].endLabel).toBe('9:25 AM');
  });

  it('handles 12-hour clock rollovers cleanly', () => {
    expect(addMinutesToLabel('11:45 AM', 30)).toBe('12:15 PM');
    expect(addMinutesToLabel('11:50 PM', 20)).toBe('12:10 AM');
  });
});
