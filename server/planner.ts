import { addMinutesToLabel, formatClock } from './db.js';
import type { BlockKind, EnergyLevel } from './types.js';

export interface PlannedBlockDraft {
  title: string;
  parentTask: string;
  tip: string;
  kind: BlockKind;
  durationMinutes: number;
  startLabel: string;
  endLabel: string;
}

export interface GeneratedPlanResult {
  title: string;
  strategyNote: string;
  provider: 'gemini' | 'openai' | 'local';
  blocks: PlannedBlockDraft[];
}

interface RawAiPlan {
  title?: string;
  strategyNote?: string;
  blocks?: Array<{
    title?: string;
    parentTask?: string;
    tip?: string;
    kind?: string;
    durationMinutes?: number;
  }>;
}

const QUICK_WIN_VERBS = ['reply', 'email', 'message', 'text', 'call', 'clean', 'tidy', 'organize', 'check', 'submit', 'pay', 'stretch', 'water', 'hydrate'];
const BREAK_WORDS = ['stretch', 'hydrate', 'walk', 'breathe', 'coffee', 'snack', 'merienda', 'break', 'take a rest', 'rest eyes', 'rest up'];

function splitBrainDump(raw: string): string[] {
  const parts = raw
    .split(/\r?\n|;|,|\band then\b|\bthen\b/gi)
    .map((s) => s.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter((s) => s.length >= 2);
  return parts.length > 0 ? parts : ['Organize today’s top task into one concrete first step'];
}

function hasWord(text: string, words: string[]): boolean {
  return words.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(text));
}

function classifyTask(task: string): 'break' | 'quick' | 'deep' {
  if (hasWord(task, BREAK_WORDS)) return 'break';
  if (hasWord(task, QUICK_WIN_VERBS) || task.split(/\s+/).length <= 4) return 'quick';
  return 'deep';
}

function makeMicroSteps(task: string, energy: EnergyLevel): Array<{ title: string; tip: string; kind: BlockKind; durationMinutes: number }> {
  const category = classifyTask(task);
  if (category === 'break') {
    return [
      {
        title: task,
        tip: 'Keep this screen-free so your eyes and shoulders actually reset.',
        kind: 'break',
        durationMinutes: 5,
      },
    ];
  }

  if (category === 'quick') {
    const mins = energy === 'low' ? 10 : 15;
    return [
      {
        title: `Wrap up: ${task}`,
        tip: 'Set a crisp finish line—done is better than over-polishing.',
        kind: 'warmup',
        durationMinutes: mins,
      },
    ];
  }

  // Deep tasks split into 2 concrete micro-steps so nothing feels overwhelming
  if (energy === 'low') {
    return [
      {
        title: `Open & outline first 10% of "${task}"`,
        tip: 'Low-energy rule: just open the file and write a messy outline first.',
        kind: 'warmup',
        durationMinutes: 15,
      },
      {
        title: `Finish one small piece of "${task}"`,
        tip: 'Stop as soon as the timer chimes—momentum beats exhaustion.',
        kind: 'focus',
        durationMinutes: 15,
      },
    ];
  }

  if (energy === 'high') {
    return [
      {
        title: `Core build sprint: ${task}`,
        tip: 'Silence notifications and push the hardest chunk while energy is high.',
        kind: 'focus',
        durationMinutes: 25,
      },
      {
        title: `Verify & polish: ${task}`,
        tip: 'Test edge cases or review your work cleanly before moving on.',
        kind: 'focus',
        durationMinutes: 20,
      },
    ];
  }

  return [
    {
      title: `Start & map out: ${task}`,
      tip: 'List 3 tiny sub-items and knock out the first one.',
      kind: 'warmup',
      durationMinutes: 15,
    },
    {
      title: `Deep block: ${task}`,
      tip: 'Stay on this single step until the ring finishes.',
      kind: 'focus',
      durationMinutes: 25,
    },
  ];
}

export function buildLocalEnergyPlan(input: {
  brainDump: string;
  energy: EnergyLevel;
  availableMinutes: number;
  startLabel?: string;
}): GeneratedPlanResult {
  const tasks = splitBrainDump(input.brainDump);
  const orderedTasks = [...tasks].sort((a, b) => {
    const score = (t: string) => {
      const cat = classifyTask(t);
      if (input.energy === 'low') return cat === 'quick' ? 0 : cat === 'break' ? 1 : 2;
      if (input.energy === 'high') return cat === 'deep' ? 0 : cat === 'quick' ? 1 : 2;
      return cat === 'quick' ? 0 : cat === 'deep' ? 1 : 2;
    };
    return score(a) - score(b);
  });

  const candidateSteps: Array<{ title: string; parentTask: string; tip: string; kind: BlockKind; durationMinutes: number }> = [];
  for (const task of orderedTasks) {
    const steps = makeMicroSteps(task, input.energy);
    for (const step of steps) {
      candidateSteps.push({ ...step, parentTask: task });
    }
  }

  // Fit inside availableMinutes (up to 8 hours / 480m) and insert a 5m breather after ~45m of focus work
  const fitted: Array<{ title: string; parentTask: string; tip: string; kind: BlockKind; durationMinutes: number }> = [];
  let used = 0;
  let focusSinceBreak = 0;
  const maxMins = Math.max(15, Math.min(480, input.availableMinutes));

  for (const step of candidateSteps) {
    if (used + step.durationMinutes > maxMins) {
      const remaining = maxMins - used;
      if (remaining >= 10 && step.kind !== 'break') {
        fitted.push({ ...step, durationMinutes: remaining });
        used += remaining;
      }
      break;
    }

    fitted.push(step);
    used += step.durationMinutes;

    if (step.kind === 'break') {
      focusSinceBreak = 0;
    } else {
      focusSinceBreak += step.durationMinutes;
      if (focusSinceBreak >= 45 && used + 5 <= maxMins) {
        fitted.push({
          title: '5-minute breather & water refill',
          parentTask: 'Recovery break',
          tip: 'Stand up and look away from the screen before the next focus round.',
          kind: 'break',
          durationMinutes: 5,
        });
        used += 5;
        focusSinceBreak = 0;
      }
    }
  }

  if (fitted.length === 0) {
    fitted.push({
      title: `First 15-minute step on "${tasks[0]}"`,
      parentTask: tasks[0],
      tip: 'Start tiny—just get the first draft on screen.',
      kind: 'warmup',
      durationMinutes: Math.min(20, maxMins),
    });
  }

  let cursor = input.startLabel ?? formatClock(new Date());
  const blocks: PlannedBlockDraft[] = fitted.map((item) => {
    const startLabel = cursor;
    const endLabel = addMinutesToLabel(startLabel, item.durationMinutes);
    cursor = endLabel;
    return {
      ...item,
      startLabel,
      endLabel,
    };
  });

  const titleByEnergy: Record<EnergyLevel, string> = {
    low: 'Gentle momentum plan',
    medium: 'Balanced timebox flow',
    high: 'Deep focus sprint',
  };

  const noteByEnergy: Record<EnergyLevel, string> = {
    low: `Low-energy pacing: front-loaded lighter ${blocks[0]?.durationMinutes ?? 15}m wins so you build momentum without burnout.`,
    medium: `Steady pacing: mixed a warm-up step with 20–25m focus blocks and a built-in breather across ${used} minutes.`,
    high: `High-energy sprint: prioritized your heaviest tasks first in focused 25m blocks across ${used} minutes.`,
  };

  return {
    title: titleByEnergy[input.energy],
    strategyNote: noteByEnergy[input.energy],
    provider: 'local',
    blocks,
  };
}

function normalizeAiResponse(
  raw: RawAiPlan,
  provider: 'gemini' | 'openai',
  fallback: GeneratedPlanResult,
  startLabel: string
): GeneratedPlanResult {
  if (!raw.blocks || !Array.isArray(raw.blocks) || raw.blocks.length === 0) {
    return fallback;
  }

  let cursor = startLabel;
  const blocks: PlannedBlockDraft[] = raw.blocks
    .filter((b) => typeof b.title === 'string' && b.title.trim().length > 0)
    .slice(0, 20)
    .map((b) => {
      const duration = Math.max(5, Math.min(480, Math.round(Number(b.durationMinutes) || 20)));
      const kind: BlockKind = b.kind === 'warmup' || b.kind === 'break' ? b.kind : 'focus';
      const s = cursor;
      const e = addMinutesToLabel(s, duration);
      cursor = e;
      return {
        title: b.title!.trim(),
        parentTask: (b.parentTask ?? b.title!).trim(),
        tip: (b.tip ?? 'Focus on one concrete outcome during this block.').trim(),
        kind,
        durationMinutes: duration,
        startLabel: s,
        endLabel: e,
      };
    });

  if (blocks.length === 0) return fallback;

  return {
    title: raw.title?.trim() || fallback.title,
    strategyNote: raw.strategyNote?.trim() || fallback.strategyNote,
    provider,
    blocks,
  };
}

export async function generateEnergyPlan(input: {
  brainDump: string;
  energy: EnergyLevel;
  availableMinutes: number;
  startLabel?: string;
}): Promise<GeneratedPlanResult> {
  const startLabel = input.startLabel ?? formatClock(new Date());
  const localFallback = buildLocalEnergyPlan({ ...input, startLabel });

  const prompt = [
    `You are a calm productivity planner. Break the user's messy task list into realistic 5-30 minute micro-blocks matching their energy level.`,
    `Energy: ${input.energy}. Available minutes: ${input.availableMinutes}.`,
    `Tasks: ${input.brainDump}`,
    `Return strict JSON only: { "title": string, "strategyNote": string, "blocks": [{ "title": string, "parentTask": string, "tip": string, "kind": "warmup"|"focus"|"break", "durationMinutes": number }] }.`,
    `Total durationMinutes should not exceed ${input.availableMinutes}. Keep titles concise and actionable.`,
  ].join('\n');

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        }
      );
      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) {
          const parsed = JSON.parse(text) as RawAiPlan;
          return normalizeAiResponse(parsed, 'gemini', localFallback, startLabel);
        }
      }
    } catch {
      // Fall back cleanly to local deterministic planner
    }
  }

  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (openaiKey) {
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = json.choices?.[0]?.message?.content;
        if (text) {
          const parsed = JSON.parse(text) as RawAiPlan;
          return normalizeAiResponse(parsed, 'openai', localFallback, startLabel);
        }
      }
    } catch {
      // Fall back cleanly to local deterministic planner
    }
  }

  return localFallback;
}
