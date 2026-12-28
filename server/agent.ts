import { isStepCount, tool, ToolLoopAgent, type LanguageModel } from 'ai';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { formatClock } from './db.js';
import { buildLocalEnergyPlan, repaceRemainingBlocks } from './planner.js';
import { createSqliteStore, type PaceStore } from './store.js';
import type {
  AgentAction,
  BlockKind,
  EnergyLevel,
  FocusPlan,
  LaterTask,
  ParkedThought,
  StreakSummary,
  UserId,
} from './types.js';

export const DEFAULT_GATEWAY_MODEL = 'anthropic/claude-sonnet-5.6';

export interface PaceAgentInput {
  store?: PaceStore;
  db?: DatabaseSync;
  userId: UserId;
  message: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  startLabel?: string;
  modelOverride?: LanguageModel;
}

export interface PaceAgentResult {
  reply: string;
  mode: 'gateway' | 'local';
  model: string | null;
  actions: AgentAction[];
  plan: FocusPlan | null;
  streak: StreakSummary;
  thoughts: ParkedThought[];
  laterTasks: LaterTask[];
}

export function isAiGatewayConfigured(): boolean {
  return Boolean(
    process.env.AI_GATEWAY_API_KEY?.trim() || process.env.VERCEL_OIDC_TOKEN?.trim()
  );
}

async function buildSnapshot(store: PaceStore, userId: UserId) {
  const [plan, streak, thoughts, laterTasks] = await Promise.all([
    store.getLatestPlan(userId),
    store.getStreakSummary(userId),
    store.listParkedThoughts(userId),
    store.listLater(userId),
  ]);
  return { plan, streak, thoughts, laterTasks };
}

function sanitizeHistory(
  history: Array<{ role: 'user' | 'assistant'; content: string }> = []
): Array<{ role: 'user' | 'assistant'; content: string }> {
  return history
    .filter(
      (item) =>
        item &&
        (item.role === 'user' || item.role === 'assistant') &&
        typeof item.content === 'string' &&
        item.content.trim().length > 0
    )
    .slice(-8)
    .map((item) => ({
      role: item.role,
      content: item.content.trim().slice(0, 1000),
    }));
}

function parseMinutesFromText(text: string): number | null {
  const hrMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/i);
  const minMatch = text.match(/(\d+)\s*(?:m|min|mins|minute|minutes)\b/i);
  let total = 0;
  if (hrMatch) total += Math.round(Number(hrMatch[1]) * 60);
  if (minMatch) total += Number(minMatch[1]);
  if (total <= 0) return null;
  return Math.max(1, Math.min(480, total));
}

function detectKind(text: string): BlockKind {
  if (/\b(?:break|stretch|walk|water|hydrate|rest|breather|merienda|coffee|snack)\b/i.test(text)) {
    return 'break';
  }
  if (/\b(?:warm[- ]?up|skim|outline|tidy|quick win|easy win)\b/i.test(text)) {
    return 'warmup';
  }
  return 'focus';
}

function detectEnergy(text: string): EnergyLevel | null {
  if (/\b(?:low|tired|exhausted|drained|sleepy|gentle|burned out|burnt out|beat)\b/i.test(text)) {
    return 'low';
  }
  if (/\b(?:high|energized|pumped|locked in|deep|fresh)\b/i.test(text)) {
    return 'high';
  }
  if (/\b(?:medium|steady|okay|normal|balanced)\b/i.test(text)) {
    return 'medium';
  }
  return null;
}

async function runLocalAgentFallback(
  store: PaceStore,
  userId: UserId,
  rawMessage: string,
  startLabel: string,
  note?: string
): Promise<PaceAgentResult> {
  const msg = rawMessage.trim();
  const lower = msg.toLowerCase();
  const actions: AgentAction[] = [];
  let reply = '';

  const currentPlan = await store.getLatestPlan(userId);

  // 1. Shift schedule to now
  if (/\b(?:shift|start now|running late|behind schedule|reschedule)\b/i.test(lower)) {
    if (!currentPlan) {
      reply =
        'You don’t have an active plan yet. Ask me to build a new plan and I’ll schedule it starting right now.';
    } else {
      await store.shiftPlanToNow(userId, currentPlan.id, startLabel);
      actions.push({
        tool: 'shiftScheduleToNow',
        summary: `Shifted unfinished blocks to start at ${startLabel}`,
      });
      reply = `Done—your remaining blocks now start at ${startLabel}, and completed work stayed untouched.`;
    }
  }
  // 2. Re-pace remaining blocks
  else if (
    /\b(?:re-?pace|repacing|pace down|slow down|tired|exhausted|drained|burned out|burnt out|switch to (?:low|medium|high)|change energy)\b/i.test(
      lower
    )
  ) {
    const targetEnergy = detectEnergy(lower) ?? 'low';
    if (!currentPlan) {
      reply =
        'There’s no active plan to re-pace yet. Tell me your tasks and I’ll build one matched to your energy.';
    } else {
      const unfinished = currentPlan.blocks.filter((b) => !b.done);
      if (unfinished.length === 0) {
        reply =
          'Everything in your current plan is already done! Ask me to build a new flow whenever you’re ready.';
      } else {
        const repaced = repaceRemainingBlocks(unfinished, targetEnergy, startLabel);
        await store.replaceUnfinishedBlocks(userId, currentPlan.id, {
          energy: targetEnergy,
          strategyNote: repaced.strategyNote,
          blocks: repaced.blocks,
        });
        actions.push({
          tool: 'repaceRemaining',
          summary: `Re-paced ${unfinished.length} remaining block${unfinished.length === 1 ? '' : 's'} for ${targetEnergy} energy`,
        });
        reply = `Got it—I kept your finished work and re-paced the remaining blocks for ${targetEnergy} energy starting at ${startLabel}.`;
      }
    }
  }
  // 3. Park a thought
  else if (/\b(?:park|jot down|remind me|save thought|note to self)\b/i.test(lower)) {
    const cleaned = msg
      .replace(
        /^(?:please\s+)?(?:park(?: a thought)?|jot down|remind me(?: to)?|save thought|note to self)[:\s-]*/i,
        ''
      )
      .trim();
    const thoughtText = cleaned.length >= 2 ? cleaned.slice(0, 200) : msg.slice(0, 200);
    await store.addParkedThought(userId, thoughtText);
    actions.push({
      tool: 'parkThought',
      summary: `Parked “${thoughtText}”`,
    });
    reply = `Parked “${thoughtText}” in your Today inbox so you can stay locked in on the current block.`;
  }
  // 4. Add a block
  else if (/\b(?:add|schedule|insert|put)\b/i.test(lower)) {
    const kind = detectKind(lower);
    const parsedMins = parseMinutesFromText(lower);
    const durationMinutes = parsedMins ?? (kind === 'break' ? 10 : kind === 'warmup' ? 10 : 25);

    const strippedTitle = msg
      .replace(/^(?:please\s+)?(?:can you\s+)?(?:add|schedule|insert|put)\s+(?:a\s+|an\s+)?/i, '')
      .replace(/\b(?:for\s+)?\d+(?:\.\d+)?\s*(?:h|hr|hrs|hour|hours|m|min|mins|minute|minutes)\b/gi, '')
      .replace(/\b(?:to (?:my |today'?s )?(?:plan|schedule|flow))\b/gi, '')
      .replace(/\s+/g, ' ')
      .replace(/^[-–—:\s]+|[-–—:\s]+$/g, '')
      .trim();
    const title =
      strippedTitle.length >= 2
        ? strippedTitle.charAt(0).toUpperCase() + strippedTitle.slice(1)
        : kind === 'break'
        ? 'Stretch & water break'
        : kind === 'warmup'
        ? 'Quick warm-up step'
        : 'Focused sprint';

    if (!currentPlan) {
      const built = buildLocalEnergyPlan({
        brainDump: title,
        energy: kind === 'break' ? 'low' : 'medium',
        availableMinutes: Math.max(15, durationMinutes),
        startLabel,
      });
      await store.savePlan(userId, {
        title: built.title,
        brainDump: title,
        energy: kind === 'break' ? 'low' : 'medium',
        availableMinutes: Math.max(15, durationMinutes),
        provider: 'local',
        strategyNote: built.strategyNote,
        blocks: built.blocks,
      });
      actions.push({
        tool: 'generateNewPlan',
        summary: `Created a new ${Math.max(15, durationMinutes)}m plan with “${title}”`,
      });
      reply = `Created a fresh plan starting at ${startLabel} with “${title}”.`;
    } else {
      await store.addManualBlock(userId, currentPlan.id, { title, durationMinutes, kind });
      actions.push({
        tool: 'addBlock',
        summary: `Added ${durationMinutes}m ${kind === 'warmup' ? 'warm-up' : kind}: ${title}`,
      });
      reply = `Added a ${durationMinutes}-minute ${kind === 'warmup' ? 'warm-up' : kind} (“${title}”) to your schedule.`;
    }
  }
  // 5. Build a brand-new plan
  else if (
    /\b(?:new plan|plan my|build a (?:plan|flow)|create a (?:plan|flow)|make a (?:plan|flow))\b/i.test(
      lower
    )
  ) {
    const energy = detectEnergy(lower) ?? 'medium';
    const mins = Math.max(15, parseMinutesFromText(lower) ?? 90);
    const dump = msg
      .replace(/^.*?(?:new plan|plan my|build a (?:plan|flow)|create a (?:plan|flow)|make a (?:plan|flow))[:\s-]*/i, '')
      .trim();
    const brainDump =
      dump.length >= 3
        ? dump
        : 'Review top priorities, finish main sprint, take a short stretch break';
    const built = buildLocalEnergyPlan({ brainDump, energy, availableMinutes: mins, startLabel });
    await store.savePlan(userId, {
      title: built.title,
      brainDump,
      energy,
      availableMinutes: mins,
      provider: 'local',
      strategyNote: built.strategyNote,
      blocks: built.blocks,
    });
    actions.push({
      tool: 'generateNewPlan',
      summary: `Built ${built.title} (${mins}m, ${energy} energy)`,
    });
    reply = `Built a new ${energy}-energy plan starting at ${startLabel} with ${built.blocks.length} timeboxed blocks.`;
  }
  // 6. Status / "what should I do next?"
  else {
    const snap = await buildSnapshot(store, userId);
    const nextBlock = snap.plan?.blocks.find((b) => !b.done);
    if (!snap.plan) {
      reply =
        'You don’t have a plan yet. Tell me what you want to work on or click “New plan” to get started.';
    } else if (!nextBlock) {
      reply = `You’ve completed all ${snap.plan.blocks.length} blocks in “${snap.plan.title}” (${snap.streak.todayMinutes}m focused today). Great work!`;
    } else {
      const doneCount = snap.plan.blocks.filter((b) => b.done).length;
      reply = `Next up is “${nextBlock.title}” (${nextBlock.durationMinutes}m, ${nextBlock.startLabel}–${nextBlock.endLabel}). You’re ${doneCount}/${snap.plan.blocks.length} done today with ${snap.streak.todayMinutes}m focused.`;
    }
  }

  return {
    reply: note ? `${reply} (${note})` : reply,
    mode: 'local',
    model: null,
    actions,
    ...(await buildSnapshot(store, userId)),
  };
}

export async function runPaceAgent(input: PaceAgentInput): Promise<PaceAgentResult> {
  const store = input.store ?? (input.db ? createSqliteStore(input.db) : null);
  if (!store) {
    throw new Error('PaceAgent requires a store or database instance.');
  }

  const startLabel = input.startLabel ?? formatClock(new Date());
  const useGateway = Boolean(input.modelOverride) || isAiGatewayConfigured();

  if (!useGateway) {
    return runLocalAgentFallback(store, input.userId, input.message, startLabel);
  }

  const modelId = process.env.AI_GATEWAY_MODEL?.trim() || DEFAULT_GATEWAY_MODEL;
  const actions: AgentAction[] = [];

  const tools = {
    getTodayOverview: tool({
      description:
        'Read the user’s active plan, blocks (with IDs and done status), streak, parked thoughts, and Later list.',
      inputSchema: z.object({}),
      execute: async () => buildSnapshot(store, input.userId),
    }),

    addBlock: tool({
      description: 'Add a new timebox block to the user’s active plan.',
      inputSchema: z.object({
        title: z.string().min(2).max(140),
        durationMinutes: z.number().int().min(1).max(480),
        kind: z.enum(['warmup', 'focus', 'break']),
      }),
      execute: async ({ title, durationMinutes, kind }) => {
        const plan = await store.getLatestPlan(input.userId);
        if (!plan) {
          return { ok: false, error: 'No active plan found. Create one first with generateNewPlan.' };
        }
        const added = await store.addManualBlock(input.userId, plan.id, {
          title,
          durationMinutes,
          kind,
        });
        if (!added) return { ok: false, error: 'Could not add block.' };
        actions.push({
          tool: 'addBlock',
          summary: `Added ${durationMinutes}m ${kind === 'warmup' ? 'warm-up' : kind}: ${title}`,
        });
        return { ok: true, block: added.block };
      },
    }),

    updateBlock: tool({
      description:
        'Update an existing block’s title, duration, or done status using its real numeric blockId.',
      inputSchema: z.object({
        blockId: z.number().int().positive(),
        title: z.string().min(2).max(140).optional(),
        durationMinutes: z.number().int().min(1).max(480).optional(),
        done: z.boolean().optional(),
      }),
      execute: async ({ blockId, title, durationMinutes, done }) => {
        const updated = await store.updateBlock(input.userId, blockId, {
          title,
          durationMinutes,
          done,
        });
        if (!updated) return { ok: false, error: `Block ${blockId} not found.` };
        actions.push({
          tool: 'updateBlock',
          summary:
            done === true
              ? `Marked “${updated.block.title}” done`
              : `Updated “${updated.block.title}”`,
        });
        return { ok: true, block: updated.block };
      },
    }),

    deleteBlock: tool({
      description: 'Remove a block from the user’s plan by its real numeric blockId.',
      inputSchema: z.object({
        blockId: z.number().int().positive(),
      }),
      execute: async ({ blockId }) => {
        const res = await store.deleteBlock(input.userId, blockId);
        if (!res.deleted) return { ok: false, error: `Block ${blockId} not found.` };
        actions.push({ tool: 'deleteBlock', summary: `Removed block #${blockId}` });
        return { ok: true };
      },
    }),

    shiftScheduleToNow: tool({
      description: `Shift all unfinished blocks in today’s active plan so they start right now (${startLabel}).`,
      inputSchema: z.object({}),
      execute: async () => {
        const plan = await store.getLatestPlan(input.userId);
        if (!plan) return { ok: false, error: 'No active plan found.' };
        const shifted = await store.shiftPlanToNow(input.userId, plan.id, startLabel);
        actions.push({
          tool: 'shiftScheduleToNow',
          summary: `Shifted unfinished blocks to start at ${startLabel}`,
        });
        return { ok: true, plan: shifted };
      },
    }),

    repaceRemaining: tool({
      description:
        'Re-pace only the unfinished blocks in today’s plan to match a new energy level without deleting completed work.',
      inputSchema: z.object({
        energy: z.enum(['low', 'medium', 'high']),
      }),
      execute: async ({ energy }) => {
        const plan = await store.getLatestPlan(input.userId);
        if (!plan) return { ok: false, error: 'No active plan found.' };
        const unfinished = plan.blocks.filter((b) => !b.done);
        if (unfinished.length === 0) return { ok: false, error: 'All blocks are already completed.' };
        const repaced = repaceRemainingBlocks(unfinished, energy, startLabel);
        const updated = await store.replaceUnfinishedBlocks(input.userId, plan.id, {
          energy,
          strategyNote: repaced.strategyNote,
          blocks: repaced.blocks,
        });
        actions.push({
          tool: 'repaceRemaining',
          summary: `Re-paced ${unfinished.length} remaining block${unfinished.length === 1 ? '' : 's'} for ${energy} energy`,
        });
        return { ok: true, plan: updated };
      },
    }),

    generateNewPlan: tool({
      description: 'Generate and save a fresh energy-matched plan from a list of tasks.',
      inputSchema: z.object({
        brainDump: z.string().min(3).max(1000),
        energy: z.enum(['low', 'medium', 'high']),
        availableMinutes: z.number().int().min(15).max(480),
      }),
      execute: async ({ brainDump, energy, availableMinutes }) => {
        const built = buildLocalEnergyPlan({ brainDump, energy, availableMinutes, startLabel });
        const saved = await store.savePlan(input.userId, {
          title: built.title,
          brainDump,
          energy,
          availableMinutes,
          provider: 'local',
          strategyNote: built.strategyNote,
          blocks: built.blocks,
        });
        actions.push({
          tool: 'generateNewPlan',
          summary: `Built ${built.title} (${availableMinutes}m, ${energy} energy)`,
        });
        return { ok: true, plan: saved };
      },
    }),

    parkThought: tool({
      description: 'Save a quick distracting thought into the user’s Today inbox.',
      inputSchema: z.object({
        text: z.string().min(2).max(200),
      }),
      execute: async ({ text }) => {
        const thought = await store.addParkedThought(input.userId, text);
        actions.push({ tool: 'parkThought', summary: `Parked “${thought.text}”` });
        return { ok: true, thought };
      },
    }),
  };

  const instructions = [
    'You are Pace Coach, a calm, friendly energy-matched timeboxing assistant inside the Pace app.',
    `The user’s current local time is ${startLabel}.`,
    'Always call getTodayOverview before modifying, reordering, or referencing specific block IDs.',
    'Never invent block IDs or claim you changed something unless the corresponding tool returned ok: true.',
    'Keep replies warm, concise (1–3 short sentences), and free of developer jargon.',
  ].join(' ');

  const messages = [
    ...sanitizeHistory(input.history),
    { role: 'user' as const, content: input.message.trim().slice(0, 1000) },
  ];

  try {
    const agent = new ToolLoopAgent({
      model: input.modelOverride ?? modelId,
      instructions,
      tools,
      stopWhen: isStepCount(6),
    });

    const result = await agent.generate({ messages });
    const reply = result.text?.trim() || 'All set—I updated your schedule.';

    return {
      reply,
      mode: 'gateway',
      model: input.modelOverride ? 'mock' : modelId,
      actions,
      ...(await buildSnapshot(store, input.userId)),
    };
  } catch {
    return runLocalAgentFallback(
      store,
      input.userId,
      input.message,
      startLabel,
      'AI Gateway was unavailable, so Pace Coach ran locally.'
    );
  }
}
