import { addMinutesToLabel, formatClock } from './db.js';
import type { BlockKind, EnergyLevel, StarterTemplate, TimeboxBlock } from './types.js';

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

export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    id: 'gentle-reset',
    title: 'Gentle Reset',
    subtitle: 'Easy 45-minute ramp when energy feels low',
    energy: 'low',
    availableMinutes: 45,
    brainDump: 'Clear desk & pick one tiny win, work on easiest piece, stretch & drink water, wrap up & jot next step',
    strategyNote: 'Gentle pacing: starts with a 10m tidy win and short 15m sprints with a screen-free breather.',
    blocks: [
      {
        title: 'Clear desk & pick one tiny win',
        parentTask: 'Reset space',
        tip: 'Close extra tabs and choose just one simple task to start.',
        kind: 'warmup',
        durationMinutes: 10,
      },
      {
        title: 'Work through the easiest piece',
        parentTask: 'Easy win',
        tip: 'Aim for progress, not perfection. Stop when the ring chimes.',
        kind: 'focus',
        durationMinutes: 15,
      },
      {
        title: 'Stand up, stretch & drink water',
        parentTask: 'Recovery break',
        tip: 'Look away from the screen and relax your shoulders.',
        kind: 'break',
        durationMinutes: 5,
      },
      {
        title: 'Wrap up & jot your next step',
        parentTask: 'Clean wrap-up',
        tip: 'Write down where you left off so restarting later feels easy.',
        kind: 'focus',
        durationMinutes: 15,
      },
    ],
  },
  {
    id: 'steady-study',
    title: 'Steady Study',
    subtitle: 'Balanced 90-minute session with a built-in breather',
    energy: 'medium',
    availableMinutes: 90,
    brainDump: 'Skim notes & set target, core study sprint, eyes off screen break, practice problems, review takeaways',
    strategyNote: 'Steady pacing: opens with a 15m warm-up, pairs two 25m focus sprints with a 5m break, and finishes with a review.',
    blocks: [
      {
        title: 'Skim notes & set 1 clear target',
        parentTask: 'Warm-up prep',
        tip: 'Pick the single concept or deliverable that matters most today.',
        kind: 'warmup',
        durationMinutes: 15,
      },
      {
        title: 'Core study or build sprint',
        parentTask: 'Main focus',
        tip: 'Keep notifications muted until the timer hits zero.',
        kind: 'focus',
        durationMinutes: 25,
      },
      {
        title: 'Eyes off screen & stretch',
        parentTask: 'Recovery break',
        tip: 'Grab water and step back from your desk for a few minutes.',
        kind: 'break',
        durationMinutes: 5,
      },
      {
        title: 'Practice problems or second sprint',
        parentTask: 'Active practice',
        tip: 'Test what you learned without checking the answer right away.',
        kind: 'focus',
        durationMinutes: 25,
      },
      {
        title: 'Review & summarize key takeaways',
        parentTask: 'Wrap-up review',
        tip: 'Capture 3 short bullet points you want to remember tomorrow.',
        kind: 'focus',
        durationMinutes: 20,
      },
    ],
  },
  {
    id: 'deep-build',
    title: 'Deep Build',
    subtitle: 'Full 3-hour sprint cadence with recovery breaks',
    energy: 'high',
    availableMinutes: 180,
    brainDump: 'Tackle hardest problem, core implementation, walk break, deep feature build, stretch break, edge cases, test & refine, wrap-up notes',
    strategyNote: 'High-energy cadence: front-loads your hardest build work in focused blocks spaced by two 10m recovery breaks.',
    blocks: [
      {
        title: 'Tackle the hardest problem first',
        parentTask: 'Heavy lift',
        tip: 'Use peak energy on the trickiest decision before switching tabs.',
        kind: 'focus',
        durationMinutes: 25,
      },
      {
        title: 'Core implementation sprint',
        parentTask: 'Core build',
        tip: 'Build the main working path cleanly before polishing details.',
        kind: 'focus',
        durationMinutes: 25,
      },
      {
        title: 'Walk & refill water',
        parentTask: 'Recovery break',
        tip: 'Reset your posture and eyes before the next deep round.',
        kind: 'break',
        durationMinutes: 10,
      },
      {
        title: 'Deep feature build',
        parentTask: 'Feature work',
        tip: 'Stay locked onto one milestone and park distracting thoughts.',
        kind: 'focus',
        durationMinutes: 30,
      },
      {
        title: 'Shoulder stretch & screen rest',
        parentTask: 'Recovery break',
        tip: 'Rest your hands and stare at something across the room.',
        kind: 'break',
        durationMinutes: 10,
      },
      {
        title: 'Edge cases & integration',
        parentTask: 'Integration',
        tip: 'Handle error states, empty states, and tricky inputs.',
        kind: 'focus',
        durationMinutes: 30,
      },
      {
        title: 'Test & refine details',
        parentTask: 'Verification',
        tip: 'Run checks and verify every user path end to end.',
        kind: 'focus',
        durationMinutes: 25,
      },
      {
        title: 'Clean wrap-up & commit notes',
        parentTask: 'Wrap-up',
        tip: 'Summarize what shipped and note anything queued for next time.',
        kind: 'focus',
        durationMinutes: 25,
      },
    ],
  },
];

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

function attachTimestamps(
  items: Array<{ title: string; parentTask: string; tip: string; kind: BlockKind; durationMinutes: number }>,
  startLabel: string
): PlannedBlockDraft[] {
  let cursor = startLabel;
  return items.map((item) => {
    const s = cursor;
    const e = addMinutesToLabel(s, item.durationMinutes);
    cursor = e;
    return {
      ...item,
      startLabel: s,
      endLabel: e,
    };
  });
}

export function buildTemplateBlocks(
  template: StarterTemplate,
  startLabel?: string
): PlannedBlockDraft[] {
  return attachTimestamps(template.blocks, startLabel ?? formatClock(new Date()));
}

export function repaceRemainingBlocks(
  unfinishedBlocks: Array<Pick<TimeboxBlock, 'title' | 'parentTask' | 'tip' | 'kind' | 'durationMinutes'>>,
  targetEnergy: EnergyLevel,
  startLabel?: string
): { blocks: PlannedBlockDraft[]; strategyNote: string } {
  const drafts: Array<{ title: string; parentTask: string; tip: string; kind: BlockKind; durationMinutes: number }> = [];
  const cap = targetEnergy === 'low' ? 15 : targetEnergy === 'medium' ? 25 : 30;
  const breakEvery = targetEnergy === 'low' ? 30 : targetEnergy === 'medium' ? 45 : 50;
  let workSinceBreak = 0;

  for (const b of unfinishedBlocks) {
    if (b.kind === 'break') {
      drafts.push({
        title: b.title,
        parentTask: b.parentTask,
        tip: b.tip,
        kind: 'break',
        durationMinutes: Math.max(5, Math.min(10, b.durationMinutes)),
      });
      workSinceBreak = 0;
      continue;
    }

    if (b.durationMinutes > cap) {
      let remaining = b.durationMinutes;
      let part = 1;
      const totalParts = Math.ceil(remaining / cap);
      while (remaining > 0) {
        const chunk = remaining <= cap ? remaining : remaining - cap < 10 ? Math.ceil(remaining / 2) : cap;
        const kind: BlockKind =
          targetEnergy === 'low' && part === 1
            ? 'warmup'
            : targetEnergy === 'high'
            ? 'focus'
            : b.kind;
        drafts.push({
          title: totalParts > 1 ? `${b.title} (part ${part})` : b.title,
          parentTask: b.parentTask,
          tip:
            targetEnergy === 'low'
              ? 'Smaller gentle slice—stop right when the chime sounds.'
              : targetEnergy === 'high'
              ? 'High-energy sprint—push hard while your focus is crisp.'
              : b.tip,
          kind,
          durationMinutes: Math.max(5, chunk),
        });
        workSinceBreak += chunk;
        remaining -= chunk;
        part += 1;

        if (workSinceBreak >= breakEvery && remaining > 0) {
          drafts.push({
            title: '5-minute breather & water refill',
            parentTask: 'Recovery break',
            tip: 'Step away briefly so you stay fresh for the next slice.',
            kind: 'break',
            durationMinutes: 5,
          });
          workSinceBreak = 0;
        }
      }
    } else {
      const nextKind: BlockKind =
        targetEnergy === 'low' && b.kind === 'focus' && drafts.length === 0
          ? 'warmup'
          : targetEnergy === 'high' && b.kind === 'warmup'
          ? 'focus'
          : b.kind;
      const nextDuration =
        targetEnergy === 'low'
          ? Math.min(15, Math.max(10, b.durationMinutes))
          : Math.max(5, b.durationMinutes);
      drafts.push({
        title: b.title,
        parentTask: b.parentTask,
        tip:
          targetEnergy === 'low'
            ? 'Gentle pace: focus on just moving this one step forward.'
            : b.tip,
        kind: nextKind,
        durationMinutes: nextDuration,
      });
      workSinceBreak += nextDuration;
    }

    if (workSinceBreak >= breakEvery && drafts[drafts.length - 1]?.kind !== 'break') {
      drafts.push({
        title: '5-minute breather & water refill',
        parentTask: 'Recovery break',
        tip: 'Look away from the screen and relax your shoulders.',
        kind: 'break',
        durationMinutes: 5,
      });
      workSinceBreak = 0;
    }
  }

  // Trim trailing breather if the last block became an unnecessary break
  if (drafts.length > 1 && drafts[drafts.length - 1].kind === 'break' && drafts[drafts.length - 1].parentTask === 'Recovery break') {
    drafts.pop();
  }

  const blocks = attachTimestamps(drafts, startLabel ?? formatClock(new Date()));
  const notes: Record<EnergyLevel, string> = {
    low: 'Re-paced for low energy: remaining work split into gentler 10–15m steps with short breathers.',
    medium: 'Re-paced for medium energy: balanced remaining work into steady 15–25m sprints and breathers.',
    high: 'Re-paced for high energy: reshaped remaining blocks into focused deep sprints.',
  };

  return { blocks, strategyNote: notes[targetEnergy] };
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

  const blocks = attachTimestamps(fitted, input.startLabel ?? formatClock(new Date()));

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

  const normalized = raw.blocks
    .filter((b) => typeof b.title === 'string' && b.title.trim().length > 0)
    .slice(0, 20)
    .map((b) => ({
      title: b.title!.trim(),
      parentTask: (b.parentTask ?? b.title!).trim(),
      tip: (b.tip ?? 'Focus on one concrete outcome during this block.').trim(),
      kind: (b.kind === 'warmup' || b.kind === 'break' ? b.kind : 'focus') as BlockKind,
      durationMinutes: Math.max(5, Math.min(480, Math.round(Number(b.durationMinutes) || 20))),
    }));

  if (normalized.length === 0) return fallback;

  return {
    title: raw.title?.trim() || fallback.title,
    strategyNote: raw.strategyNote?.trim() || fallback.strategyNote,
    provider,
    blocks: attachTimestamps(normalized, startLabel),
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
