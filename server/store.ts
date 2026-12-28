import type { SupabaseClient } from '@supabase/supabase-js';
import type { DatabaseSync } from 'node:sqlite';
import {
  addManualBlock as sqliteAddManualBlock,
  addMinutesToLabel,
  addParkedThought as sqliteAddParkedThought,
  carryOverPlan as sqliteCarryOverPlan,
  deleteBlock as sqliteDeleteBlock,
  deleteLater as sqliteDeleteLater,
  deleteParkedThought as sqliteDeleteParkedThought,
  deletePlan as sqliteDeletePlan,
  duplicatePlan as sqliteDuplicatePlan,
  findUserById as sqliteFindUserById,
  formatClock,
  getLatestPlan as sqliteGetLatestPlan,
  getPlanById as sqliteGetPlanById,
  getStreakSummary as sqliteGetStreakSummary,
  getUserPreferences as sqliteGetUserPreferences,
  listLater as sqliteListLater,
  listParkedThoughts as sqliteListParkedThoughts,
  listRecentPlans as sqliteListRecentPlans,
  localIsoDate,
  reorderPlanBlocks as sqliteReorderPlanBlocks,
  replaceUnfinishedBlocks as sqliteReplaceUnfinishedBlocks,
  savePlan as sqliteSavePlan,
  shiftPlanToNow as sqliteShiftPlanToNow,
  updateBlock as sqliteUpdateBlock,
  updatePlanMeta as sqliteUpdatePlanMeta,
  updateUserPreferences as sqliteUpdateUserPreferences,
} from './db.js';
import type {
  AuthUser,
  BlockKind,
  DayDot,
  EnergyLevel,
  FocusPlan,
  LaterTask,
  ParkedThought,
  StreakSummary,
  ThemeId,
  TimeboxBlock,
  UserId,
  UserPreferences,
} from './types.js';

export interface SavePlanBlockInput {
  title: string;
  parentTask: string;
  tip: string;
  kind: BlockKind;
  durationMinutes: number;
  startLabel: string;
  endLabel: string;
}

export interface SavePlanInput {
  title: string;
  brainDump: string;
  energy: EnergyLevel;
  availableMinutes: number;
  provider: 'gemini' | 'openai' | 'local';
  strategyNote: string;
  isPinned?: boolean;
  blocks: SavePlanBlockInput[];
}

export interface ReplaceUnfinishedInput {
  energy: EnergyLevel;
  strategyNote: string;
  blocks: SavePlanBlockInput[];
}

export interface UpdateBlockPatch {
  done?: boolean;
  completedMinutes?: number;
  title?: string;
  durationMinutes?: number;
  recalculateFromNow?: boolean;
  nowLabel?: string;
}

export interface PaceStore {
  ensureProfile(userId: UserId, defaultUsername: string, startLabel?: string): Promise<AuthUser>;
  getUserPreferences(userId: UserId): Promise<UserPreferences>;
  updateUserPreferences(userId: UserId, patch: Partial<UserPreferences>): Promise<UserPreferences>;
  getLatestPlan(userId: UserId): Promise<FocusPlan | null>;
  getPlanById(planId: number, userId: UserId): Promise<FocusPlan | null>;
  listRecentPlans(userId: UserId, limit?: number): Promise<FocusPlan[]>;
  savePlan(userId: UserId, input: SavePlanInput): Promise<FocusPlan>;
  shiftPlanToNow(userId: UserId, planId: number, startLabel?: string): Promise<FocusPlan | null>;
  reorderPlanBlocks(
    userId: UserId,
    planId: number,
    orderedBlockIds: number[],
    startLabel?: string
  ): Promise<FocusPlan | null>;
  replaceUnfinishedBlocks(
    userId: UserId,
    planId: number,
    input: ReplaceUnfinishedInput
  ): Promise<FocusPlan | null>;
  updatePlanMeta(
    userId: UserId,
    planId: number,
    patch: { isPinned?: boolean; title?: string }
  ): Promise<FocusPlan | null>;
  duplicatePlan(
    userId: UserId,
    planId: number,
    opts?: { resetDone?: boolean; startLabel?: string; titleSuffix?: string }
  ): Promise<FocusPlan | null>;
  deletePlan(userId: UserId, planId: number): Promise<boolean>;
  updateBlock(
    userId: UserId,
    blockId: number,
    patch: UpdateBlockPatch
  ): Promise<{ block: TimeboxBlock; plan: FocusPlan } | null>;
  addManualBlock(
    userId: UserId,
    planId: number,
    input: { title: string; durationMinutes: number; kind?: BlockKind }
  ): Promise<{ block: TimeboxBlock; plan: FocusPlan } | null>;
  deleteBlock(
    userId: UserId,
    blockId: number
  ): Promise<{ deleted: boolean; plan: FocusPlan | null }>;
  listParkedThoughts(userId: UserId): Promise<ParkedThought[]>;
  addParkedThought(userId: UserId, text: string): Promise<ParkedThought>;
  deleteParkedThought(userId: UserId, thoughtId: number): Promise<boolean>;
  listLater(userId: UserId): Promise<LaterTask[]>;
  deleteLater(userId: UserId, id: number): Promise<boolean>;
  carryOverPlan(
    userId: UserId,
    planId: number,
    keepIds: number[],
    startLabel?: string
  ): Promise<FocusPlan | null>;
  getStreakSummary(userId: UserId): Promise<StreakSummary>;
}

const VALID_THEMES: ThemeId[] = ['mint', 'peach', 'sky'];

function normalizeTheme(raw: unknown): ThemeId {
  return raw === 'peach' || raw === 'sky' ? raw : 'mint';
}

function isoDateOffset(daysAgo: number): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return localIsoDate(d);
}

function shortWeekday(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  return ['S', 'M', 'T', 'W', 'T', 'F', 'S'][d.getDay()] ?? 'T';
}

const STARTER_BLOCKS: Array<[string, string, string, BlockKind, number]> = [
  [
    'Skim today’s notes & pick your first clear goal',
    'Review today’s notes',
    'Write down the single concrete outcome you want from this session.',
    'warmup',
    15,
  ],
  [
    'Core build sprint on your main task',
    'Work through main coding task',
    'Silence notifications until this block’s timer ring finishes.',
    'focus',
    25,
  ],
  [
    'Stand up, stretch & refill water',
    'Take a short stretch break',
    'Step away from the screen for a few minutes so your next round stays sharp.',
    'break',
    5,
  ],
  [
    'Test, polish & check off remaining items',
    'Wrap up remaining follow-ups',
    'Verify what works before closing out the session.',
    'focus',
    25,
  ],
];

export function createSqliteStore(db: DatabaseSync): PaceStore {
  const toId = (id: UserId): number => Number(id);

  return {
    async ensureProfile(userId, defaultUsername) {
      const existing = sqliteFindUserById(db, toId(userId));
      if (existing) return existing;
      return {
        id: toId(userId),
        username: defaultUsername,
        preferences: { theme: 'mint', reduceEffects: false, soundEnabled: true },
      };
    },
    async getUserPreferences(userId) {
      return sqliteGetUserPreferences(db, toId(userId));
    },
    async updateUserPreferences(userId, patch) {
      return sqliteUpdateUserPreferences(db, toId(userId), patch);
    },
    async getLatestPlan(userId) {
      return sqliteGetLatestPlan(db, toId(userId));
    },
    async getPlanById(planId, userId) {
      return sqliteGetPlanById(db, planId, toId(userId));
    },
    async listRecentPlans(userId, limit = 20) {
      return sqliteListRecentPlans(db, toId(userId), limit);
    },
    async savePlan(userId, input) {
      return sqliteSavePlan(db, toId(userId), input);
    },
    async shiftPlanToNow(userId, planId, startLabel) {
      return sqliteShiftPlanToNow(db, toId(userId), planId, startLabel);
    },
    async reorderPlanBlocks(userId, planId, orderedBlockIds, startLabel) {
      return sqliteReorderPlanBlocks(db, toId(userId), planId, orderedBlockIds, startLabel);
    },
    async replaceUnfinishedBlocks(userId, planId, input) {
      return sqliteReplaceUnfinishedBlocks(db, toId(userId), planId, input);
    },
    async updatePlanMeta(userId, planId, patch) {
      return sqliteUpdatePlanMeta(db, toId(userId), planId, patch);
    },
    async duplicatePlan(userId, planId, opts) {
      return sqliteDuplicatePlan(db, toId(userId), planId, opts);
    },
    async deletePlan(userId, planId) {
      return sqliteDeletePlan(db, toId(userId), planId);
    },
    async updateBlock(userId, blockId, patch) {
      return sqliteUpdateBlock(db, toId(userId), blockId, patch);
    },
    async addManualBlock(userId, planId, input) {
      return sqliteAddManualBlock(db, toId(userId), planId, input);
    },
    async deleteBlock(userId, blockId) {
      return sqliteDeleteBlock(db, toId(userId), blockId);
    },
    async listParkedThoughts(userId) {
      return sqliteListParkedThoughts(db, toId(userId));
    },
    async addParkedThought(userId, text) {
      return sqliteAddParkedThought(db, toId(userId), text);
    },
    async deleteParkedThought(userId, thoughtId) {
      return sqliteDeleteParkedThought(db, toId(userId), thoughtId);
    },
    async listLater(userId) {
      return sqliteListLater(db, toId(userId));
    },
    async deleteLater(userId, id) {
      return sqliteDeleteLater(db, toId(userId), id);
    },
    async carryOverPlan(userId, planId, keepIds, startLabel) {
      return sqliteCarryOverPlan(db, toId(userId), planId, keepIds, startLabel);
    },
    async getStreakSummary(userId) {
      return sqliteGetStreakSummary(db, toId(userId));
    },
  };
}

interface ProfileRow {
  id: string;
  username: string;
  theme: string;
  reduce_effects: boolean;
  sound_enabled: boolean;
}

interface PlanRow {
  id: number;
  user_id: string;
  title: string;
  brain_dump: string;
  energy: EnergyLevel;
  available_minutes: number;
  provider: 'gemini' | 'openai' | 'local';
  strategy_note: string;
  is_pinned: boolean;
  created_at: string;
}

interface BlockRow {
  id: number;
  plan_id: number;
  user_id: string;
  position: number;
  title: string;
  parent_task: string;
  tip: string;
  kind: BlockKind;
  duration_minutes: number;
  start_label: string;
  end_label: string;
  done: boolean;
  completed_minutes: number;
}

interface ThoughtRow {
  id: number;
  user_id: string;
  text: string;
  created_at: string;
}

interface LaterRow {
  id: number;
  title: string;
  duration_minutes: number;
}

interface CheckinRow {
  day_iso: string;
  focus_minutes: number;
}

function mapSupaPrefs(row: Pick<ProfileRow, 'theme' | 'reduce_effects' | 'sound_enabled'>): UserPreferences {
  return {
    theme: normalizeTheme(row.theme),
    reduceEffects: Boolean(row.reduce_effects),
    soundEnabled: row.sound_enabled === undefined ? true : Boolean(row.sound_enabled),
  };
}

function mapSupaBlock(row: BlockRow): TimeboxBlock {
  return {
    id: Number(row.id),
    planId: Number(row.plan_id),
    position: Number(row.position),
    title: row.title,
    parentTask: row.parent_task,
    tip: row.tip,
    kind: row.kind,
    durationMinutes: Number(row.duration_minutes),
    startLabel: row.start_label,
    endLabel: row.end_label,
    done: Boolean(row.done),
    completedMinutes: Number(row.completed_minutes),
  };
}

function mapSupaPlan(row: PlanRow, blocks: TimeboxBlock[]): FocusPlan {
  const sorted = [...blocks].sort((a, b) => a.position - b.position || a.id - b.id);
  return {
    id: Number(row.id),
    userId: row.user_id,
    title: row.title,
    brainDump: row.brain_dump,
    energy: row.energy,
    availableMinutes: Number(row.available_minutes),
    provider: row.provider,
    strategyNote: row.strategy_note,
    isPinned: Boolean(row.is_pinned),
    createdAt: row.created_at,
    blocks: sorted,
  };
}

function mapSupaThought(row: ThoughtRow): ParkedThought {
  return {
    id: Number(row.id),
    userId: row.user_id,
    text: row.text,
    createdAt: row.created_at,
  };
}

function assertNoError(error: { message: string; code?: string } | null, context: string): void {
  if (error) {
    throw new Error(`${context}: ${error.message}`);
  }
}

export function createSupabaseStore(client: SupabaseClient): PaceStore {
  const getPlanById = async (planId: number, userId: UserId): Promise<FocusPlan | null> => {
    const uid = String(userId);
    const { data: planData, error: planErr } = await client
      .from('plans')
      .select('*')
      .eq('id', planId)
      .eq('user_id', uid)
      .maybeSingle();
    assertNoError(planErr, 'Failed to fetch plan');
    if (!planData) return null;

    const { data: blockData, error: blockErr } = await client
      .from('blocks')
      .select('*')
      .eq('plan_id', planId)
      .eq('user_id', uid)
      .order('position', { ascending: true })
      .order('id', { ascending: true });
    assertNoError(blockErr, 'Failed to fetch plan blocks');

    return mapSupaPlan(
      planData as unknown as PlanRow,
      ((blockData ?? []) as unknown as BlockRow[]).map(mapSupaBlock)
    );
  };

  const getLatestPlan = async (userId: UserId): Promise<FocusPlan | null> => {
    const uid = String(userId);
    const { data: planData, error: planErr } = await client
      .from('plans')
      .select('*')
      .eq('user_id', uid)
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle();
    assertNoError(planErr, 'Failed to fetch latest plan');
    if (!planData) return null;

    const planRow = planData as unknown as PlanRow;
    const { data: blockData, error: blockErr } = await client
      .from('blocks')
      .select('*')
      .eq('plan_id', planRow.id)
      .eq('user_id', uid)
      .order('position', { ascending: true })
      .order('id', { ascending: true });
    assertNoError(blockErr, 'Failed to fetch latest plan blocks');

    return mapSupaPlan(planRow, ((blockData ?? []) as unknown as BlockRow[]).map(mapSupaBlock));
  };

  const savePlan = async (userId: UserId, input: SavePlanInput): Promise<FocusPlan> => {
    const uid = String(userId);
    const { data: planData, error: planErr } = await client
      .from('plans')
      .insert({
        user_id: uid,
        title: input.title,
        brain_dump: input.brainDump,
        energy: input.energy,
        available_minutes: Math.max(1, Math.min(480, Math.round(input.availableMinutes))),
        provider: input.provider,
        strategy_note: input.strategyNote,
        is_pinned: Boolean(input.isPinned),
      })
      .select('*')
      .single();
    assertNoError(planErr, 'Failed to create plan');

    const planRow = planData as unknown as PlanRow;
    if (input.blocks.length > 0) {
      const rows = input.blocks.map((b, idx) => ({
        plan_id: planRow.id,
        user_id: uid,
        position: idx,
        title: b.title,
        parent_task: b.parentTask,
        tip: b.tip,
        kind: b.kind,
        duration_minutes: Math.max(1, Math.min(480, Math.round(b.durationMinutes))),
        start_label: b.startLabel,
        end_label: b.endLabel,
        done: false,
        completed_minutes: 0,
      }));
      const { error: blocksErr } = await client.from('blocks').insert(rows);
      assertNoError(blocksErr, 'Failed to create plan blocks');
    }

    const full = await getPlanById(Number(planRow.id), uid);
    if (!full) throw new Error('Created plan could not be reloaded');
    return full;
  };

  const seedStarterPlan = async (uid: string, startLabel?: string): Promise<void> => {
    const { error: checkinErr } = await client
      .from('user_daily_checkins')
      .upsert(
        { user_id: uid, day_iso: isoDateOffset(0), focus_minutes: 0 },
        { onConflict: 'user_id,day_iso', ignoreDuplicates: true }
      );
    assertNoError(checkinErr, 'Failed to seed daily check-in');

    let cursor = startLabel ?? formatClock(new Date());
    const blocks: SavePlanBlockInput[] = STARTER_BLOCKS.map((b) => {
      const start = cursor;
      const end = addMinutesToLabel(start, b[4]);
      cursor = end;
      return {
        title: b[0],
        parentTask: b[1],
        tip: b[2],
        kind: b[3],
        durationMinutes: b[4],
        startLabel: start,
        endLabel: end,
      };
    });

    await savePlan(uid, {
      title: 'Starter focus flow',
      brainDump:
        'Review today’s notes, work through main coding task, take a short stretch break, wrap up remaining follow-ups',
      energy: 'medium',
      availableMinutes: 70,
      provider: 'local',
      strategyNote:
        'Started with a 15-minute warm-up block, followed by focused 25-minute sprints and a short breather.',
      isPinned: false,
      blocks,
    });
  };

  const recalculatePlanTimestamps = async (
    uid: string,
    planId: number,
    opts?: { fromNow?: boolean; startLabel?: string }
  ): Promise<FocusPlan | null> => {
    const plan = await getPlanById(planId, uid);
    if (!plan) return null;

    const fromNow = opts?.fromNow ?? false;
    let cursor = fromNow
      ? opts?.startLabel ?? formatClock(new Date())
      : opts?.startLabel ?? plan.blocks[0]?.startLabel ?? formatClock(new Date());

    let totalMinutes = 0;
    const updates = plan.blocks.map((b, idx) => {
      totalMinutes += b.durationMinutes;
      if (fromNow && b.done) {
        return { id: b.id, position: idx, start_label: b.startLabel, end_label: b.endLabel };
      }
      const start = cursor;
      const end = addMinutesToLabel(start, b.durationMinutes);
      cursor = end;
      return { id: b.id, position: idx, start_label: start, end_label: end };
    });

    await Promise.all(
      updates.map(async (u) => {
        const { error } = await client
          .from('blocks')
          .update({
            position: u.position,
            start_label: u.start_label,
            end_label: u.end_label,
          })
          .eq('id', u.id)
          .eq('user_id', uid);
        assertNoError(error, 'Failed to update block schedule');
      })
    );

    const { error: planErr } = await client
      .from('plans')
      .update({ available_minutes: Math.max(15, Math.min(480, totalMinutes)) })
      .eq('id', planId)
      .eq('user_id', uid);
    assertNoError(planErr, 'Failed to update plan duration');

    return getPlanById(planId, uid);
  };

  const getUserPreferences = async (userId: UserId): Promise<UserPreferences> => {
    const uid = String(userId);
    const { data, error } = await client
      .from('profiles')
      .select('theme, reduce_effects, sound_enabled')
      .eq('id', uid)
      .maybeSingle();
    assertNoError(error, 'Failed to read preferences');
    if (!data) return { theme: 'mint', reduceEffects: false, soundEnabled: true };
    return mapSupaPrefs(data as unknown as ProfileRow);
  };

  return {
    async ensureProfile(userId, defaultUsername, startLabel) {
      const uid = String(userId);
      const { data: existing, error: selErr } = await client
        .from('profiles')
        .select('id, username, theme, reduce_effects, sound_enabled')
        .eq('id', uid)
        .maybeSingle();
      assertNoError(selErr, 'Failed to load profile');

      if (existing) {
        const row = existing as unknown as ProfileRow;
        return {
          id: row.id,
          username: row.username,
          preferences: mapSupaPrefs(row),
        };
      }

      const trimmed = defaultUsername.trim();
      const safeName = (trimmed.length >= 2 ? trimmed : 'Friend').slice(0, 40);
      const { data: inserted, error: insErr } = await client
        .from('profiles')
        .insert({ id: uid, username: safeName })
        .select('id, username, theme, reduce_effects, sound_enabled')
        .single();

      if (insErr) {
        // Concurrent first request created the profile already — read it back without re-seeding.
        if (insErr.code === '23505') {
          const { data: retry, error: retryErr } = await client
            .from('profiles')
            .select('id, username, theme, reduce_effects, sound_enabled')
            .eq('id', uid)
            .single();
          assertNoError(retryErr, 'Failed to reload profile after conflict');
          const row = retry as unknown as ProfileRow;
          return {
            id: row.id,
            username: row.username,
            preferences: mapSupaPrefs(row),
          };
        }
        throw new Error(`Failed to create profile: ${insErr.message}`);
      }

      await seedStarterPlan(uid, startLabel);
      const row = inserted as unknown as ProfileRow;
      return {
        id: row.id,
        username: row.username,
        preferences: mapSupaPrefs(row),
      };
    },

    getUserPreferences,

    async updateUserPreferences(userId, patch) {
      const uid = String(userId);
      const current = await getUserPreferences(uid);
      const nextTheme: ThemeId =
        patch.theme && VALID_THEMES.includes(patch.theme) ? patch.theme : current.theme;
      const nextReduce =
        patch.reduceEffects !== undefined ? patch.reduceEffects : current.reduceEffects;
      const nextSound =
        patch.soundEnabled !== undefined ? patch.soundEnabled : current.soundEnabled;

      const { error } = await client
        .from('profiles')
        .update({
          theme: nextTheme,
          reduce_effects: nextReduce,
          sound_enabled: nextSound,
          updated_at: new Date().toISOString(),
        })
        .eq('id', uid);
      assertNoError(error, 'Failed to update preferences');

      return {
        theme: nextTheme,
        reduceEffects: nextReduce,
        soundEnabled: nextSound,
      };
    },

    getLatestPlan,
    getPlanById,

    async listRecentPlans(userId, limit = 20) {
      const uid = String(userId);
      const { data: planRows, error: planErr } = await client
        .from('plans')
        .select('*')
        .eq('user_id', uid)
        .order('is_pinned', { ascending: false })
        .order('id', { ascending: false })
        .limit(limit);
      assertNoError(planErr, 'Failed to list plans');

      const plans = (planRows ?? []) as unknown as PlanRow[];
      if (plans.length === 0) return [];

      const planIds = plans.map((p) => p.id);
      const { data: blockRows, error: blockErr } = await client
        .from('blocks')
        .select('*')
        .in('plan_id', planIds)
        .eq('user_id', uid)
        .order('position', { ascending: true })
        .order('id', { ascending: true });
      assertNoError(blockErr, 'Failed to list plan blocks');

      const grouped = new Map<number, TimeboxBlock[]>();
      for (const raw of (blockRows ?? []) as unknown as BlockRow[]) {
        const mapped = mapSupaBlock(raw);
        const list = grouped.get(mapped.planId) ?? [];
        list.push(mapped);
        grouped.set(mapped.planId, list);
      }

      return plans.map((row) => mapSupaPlan(row, grouped.get(Number(row.id)) ?? []));
    },

    savePlan,

    async shiftPlanToNow(userId, planId, startLabel) {
      return recalculatePlanTimestamps(String(userId), planId, {
        fromNow: true,
        startLabel: startLabel ?? formatClock(new Date()),
      });
    },

    async reorderPlanBlocks(userId, planId, orderedBlockIds, startLabel) {
      const uid = String(userId);
      const plan = await getPlanById(planId, uid);
      if (!plan) return null;

      const existingIds = new Set(plan.blocks.map((b) => b.id));
      if (
        orderedBlockIds.length !== plan.blocks.length ||
        !orderedBlockIds.every((id) => existingIds.has(id)) ||
        new Set(orderedBlockIds).size !== existingIds.size
      ) {
        return null;
      }

      await Promise.all(
        orderedBlockIds.map(async (id, idx) => {
          const { error } = await client
            .from('blocks')
            .update({ position: idx })
            .eq('id', id)
            .eq('plan_id', planId)
            .eq('user_id', uid);
          assertNoError(error, 'Failed to reorder block');
        })
      );

      return recalculatePlanTimestamps(uid, planId, {
        fromNow: false,
        startLabel: startLabel ?? plan.blocks[0]?.startLabel ?? formatClock(new Date()),
      });
    },

    async replaceUnfinishedBlocks(userId, planId, input) {
      const uid = String(userId);
      const plan = await getPlanById(planId, uid);
      if (!plan) return null;

      const doneBlocks = plan.blocks.filter((b) => b.done);
      const { error: delErr } = await client
        .from('blocks')
        .delete()
        .eq('plan_id', planId)
        .eq('user_id', uid)
        .eq('done', false);
      assertNoError(delErr, 'Failed to clear unfinished blocks');

      await Promise.all(
        doneBlocks.map(async (b, idx) => {
          const { error } = await client
            .from('blocks')
            .update({ position: idx })
            .eq('id', b.id)
            .eq('user_id', uid);
          assertNoError(error, 'Failed to re-index completed block');
        })
      );

      if (input.blocks.length > 0) {
        const startPos = doneBlocks.length;
        const rows = input.blocks.map((b, idx) => ({
          plan_id: planId,
          user_id: uid,
          position: startPos + idx,
          title: b.title,
          parent_task: b.parentTask,
          tip: b.tip,
          kind: b.kind,
          duration_minutes: Math.max(1, Math.min(480, Math.round(b.durationMinutes))),
          start_label: b.startLabel,
          end_label: b.endLabel,
          done: false,
          completed_minutes: 0,
        }));
        const { error: insErr } = await client.from('blocks').insert(rows);
        assertNoError(insErr, 'Failed to insert re-paced blocks');
      }

      const doneMinutes = doneBlocks.reduce((sum, b) => sum + b.durationMinutes, 0);
      const newMinutes = input.blocks.reduce((sum, b) => sum + b.durationMinutes, 0);
      const { error: planErr } = await client
        .from('plans')
        .update({
          energy: input.energy,
          strategy_note: input.strategyNote,
          available_minutes: Math.max(15, Math.min(480, doneMinutes + newMinutes)),
        })
        .eq('id', planId)
        .eq('user_id', uid);
      assertNoError(planErr, 'Failed to update re-paced plan');

      return getPlanById(planId, uid);
    },

    async updatePlanMeta(userId, planId, patch) {
      const uid = String(userId);
      const plan = await getPlanById(planId, uid);
      if (!plan) return null;

      const nextPinned = patch.isPinned !== undefined ? patch.isPinned : plan.isPinned;
      const nextTitle =
        patch.title !== undefined && patch.title.trim() ? patch.title.trim() : plan.title;

      const { error } = await client
        .from('plans')
        .update({ is_pinned: nextPinned, title: nextTitle })
        .eq('id', planId)
        .eq('user_id', uid);
      assertNoError(error, 'Failed to update plan metadata');

      return getPlanById(planId, uid);
    },

    async duplicatePlan(userId, planId, opts) {
      const uid = String(userId);
      const source = await getPlanById(planId, uid);
      if (!source) return null;

      const suffix = opts?.titleSuffix ?? '';
      const title = suffix ? `${source.title}${suffix}` : source.title;
      let cursor = opts?.startLabel ?? formatClock(new Date());

      const blocks = source.blocks.map((b) => {
        const startLabel = cursor;
        const endLabel = addMinutesToLabel(startLabel, b.durationMinutes);
        cursor = endLabel;
        return {
          title: b.title,
          parentTask: b.parentTask,
          tip: b.tip,
          kind: b.kind,
          durationMinutes: b.durationMinutes,
          startLabel,
          endLabel,
        };
      });

      return savePlan(uid, {
        title,
        brainDump: source.brainDump,
        energy: source.energy,
        availableMinutes: source.availableMinutes,
        provider: source.provider,
        strategyNote: source.strategyNote,
        isPinned: false,
        blocks,
      });
    },

    async deletePlan(userId, planId) {
      const uid = String(userId);
      const { data, error } = await client
        .from('plans')
        .delete()
        .eq('id', planId)
        .eq('user_id', uid)
        .select('id');
      assertNoError(error, 'Failed to delete plan');
      return Array.isArray(data) && data.length > 0;
    },

    async updateBlock(userId, blockId, patch) {
      const uid = String(userId);
      const { data: existingData, error: selErr } = await client
        .from('blocks')
        .select('*')
        .eq('id', blockId)
        .eq('user_id', uid)
        .maybeSingle();
      assertNoError(selErr, 'Failed to fetch block');
      if (!existingData) return null;

      const existing = existingData as unknown as BlockRow;
      const nextDuration =
        patch.durationMinutes !== undefined
          ? Math.max(1, Math.min(480, Math.round(patch.durationMinutes)))
          : Number(existing.duration_minutes);
      const nextEndLabel =
        patch.durationMinutes !== undefined
          ? addMinutesToLabel(existing.start_label, nextDuration)
          : existing.end_label;

      const nextDone = patch.done !== undefined ? patch.done : Boolean(existing.done);
      const nextCompletedMinutes =
        patch.completedMinutes !== undefined
          ? Math.max(0, Math.round(patch.completedMinutes))
          : patch.done === true && Number(existing.completed_minutes) === 0
          ? nextDuration
          : patch.done === false
          ? 0
          : Number(existing.completed_minutes);
      const nextTitle =
        patch.title !== undefined && patch.title.trim() ? patch.title.trim() : existing.title;

      const { data: updatedData, error: updErr } = await client
        .from('blocks')
        .update({
          done: nextDone,
          completed_minutes: nextCompletedMinutes,
          title: nextTitle,
          duration_minutes: nextDuration,
          end_label: nextEndLabel,
        })
        .eq('id', blockId)
        .eq('user_id', uid)
        .select('*')
        .single();
      assertNoError(updErr, 'Failed to update block');

      if (
        patch.done === true ||
        (patch.completedMinutes !== undefined &&
          patch.completedMinutes > Number(existing.completed_minutes))
      ) {
        const delta = Math.max(0, nextCompletedMinutes - Number(existing.completed_minutes));
        const today = isoDateOffset(0);
        const { data: prevRow, error: prevErr } = await client
          .from('user_daily_checkins')
          .select('focus_minutes')
          .eq('user_id', uid)
          .eq('day_iso', today)
          .maybeSingle();
        assertNoError(prevErr, 'Failed to read daily check-in');

        const prevMinutes = prevRow ? Number((prevRow as unknown as CheckinRow).focus_minutes) : 0;
        const { error: upsertErr } = await client
          .from('user_daily_checkins')
          .upsert(
            { user_id: uid, day_iso: today, focus_minutes: prevMinutes + delta },
            { onConflict: 'user_id,day_iso' }
          );
        assertNoError(upsertErr, 'Failed to update daily check-in');
      }

      let plan: FocusPlan | null = null;
      if (patch.recalculateFromNow) {
        plan = await recalculatePlanTimestamps(uid, Number(existing.plan_id), {
          fromNow: true,
          startLabel: patch.nowLabel ?? formatClock(new Date()),
        });
      } else if (patch.durationMinutes !== undefined) {
        plan = await recalculatePlanTimestamps(uid, Number(existing.plan_id), {
          fromNow: false,
        });
      } else {
        plan = await getPlanById(Number(existing.plan_id), uid);
      }

      const refreshedBlock =
        plan?.blocks.find((b) => b.id === blockId) ?? mapSupaBlock(updatedData as unknown as BlockRow);
      return { block: refreshedBlock, plan: plan! };
    },

    async addManualBlock(userId, planId, input) {
      const uid = String(userId);
      const plan = await getPlanById(planId, uid);
      if (!plan) return null;

      const durationMinutes = Math.max(1, Math.min(480, Math.round(input.durationMinutes)));
      const nextPos = plan.blocks.length;
      const startLabel =
        plan.blocks.length > 0
          ? plan.blocks[plan.blocks.length - 1].endLabel
          : formatClock(new Date());
      const endLabel = addMinutesToLabel(startLabel, durationMinutes);
      const kind: BlockKind = input.kind ?? 'focus';
      const tip =
        kind === 'break'
          ? 'Step away from the screen so your next block stays sharp.'
          : kind === 'warmup'
          ? 'Start light—just build easy momentum.'
          : 'Stay on this single step until the timer finishes.';

      const { data, error } = await client
        .from('blocks')
        .insert({
          plan_id: planId,
          user_id: uid,
          position: nextPos,
          title: input.title.trim(),
          parent_task: input.title.trim(),
          tip,
          kind,
          duration_minutes: durationMinutes,
          start_label: startLabel,
          end_label: endLabel,
          done: false,
          completed_minutes: 0,
        })
        .select('*')
        .single();
      assertNoError(error, 'Failed to add block');

      const updatedPlan = (await getPlanById(planId, uid))!;
      return { block: mapSupaBlock(data as unknown as BlockRow), plan: updatedPlan };
    },

    async deleteBlock(userId, blockId) {
      const uid = String(userId);
      const { data: existing, error: selErr } = await client
        .from('blocks')
        .select('plan_id')
        .eq('id', blockId)
        .eq('user_id', uid)
        .maybeSingle();
      assertNoError(selErr, 'Failed to find block');
      if (!existing) return { deleted: false, plan: null };

      const planId = Number((existing as { plan_id: number }).plan_id);
      const { error: delErr } = await client
        .from('blocks')
        .delete()
        .eq('id', blockId)
        .eq('user_id', uid);
      assertNoError(delErr, 'Failed to delete block');

      const updatedPlan = await recalculatePlanTimestamps(uid, planId, { fromNow: false });
      return { deleted: true, plan: updatedPlan };
    },

    async listParkedThoughts(userId) {
      const uid = String(userId);
      const { data, error } = await client
        .from('parked_thoughts')
        .select('*')
        .eq('user_id', uid)
        .order('id', { ascending: false })
        .limit(30);
      assertNoError(error, 'Failed to list parked thoughts');
      return ((data ?? []) as unknown as ThoughtRow[]).map(mapSupaThought);
    },

    async addParkedThought(userId, text) {
      const uid = String(userId);
      const { data, error } = await client
        .from('parked_thoughts')
        .insert({ user_id: uid, text: text.trim() })
        .select('*')
        .single();
      assertNoError(error, 'Failed to save parked thought');
      return mapSupaThought(data as unknown as ThoughtRow);
    },

    async deleteParkedThought(userId, thoughtId) {
      const uid = String(userId);
      const { data, error } = await client
        .from('parked_thoughts')
        .delete()
        .eq('id', thoughtId)
        .eq('user_id', uid)
        .select('id');
      assertNoError(error, 'Failed to delete parked thought');
      return Array.isArray(data) && data.length > 0;
    },

    async listLater(userId) {
      const uid = String(userId);
      const { data, error } = await client
        .from('later_tasks')
        .select('id, title, duration_minutes')
        .eq('user_id', uid)
        .order('id', { ascending: false });
      assertNoError(error, 'Failed to list later tasks');
      return ((data ?? []) as unknown as LaterRow[]).map((r) => ({
        id: Number(r.id),
        title: r.title,
        durationMinutes: Number(r.duration_minutes),
      }));
    },

    async deleteLater(userId, id) {
      const uid = String(userId);
      const { data, error } = await client
        .from('later_tasks')
        .delete()
        .eq('id', id)
        .eq('user_id', uid)
        .select('id');
      assertNoError(error, 'Failed to delete later task');
      return Array.isArray(data) && data.length > 0;
    },

    async carryOverPlan(userId, planId, keepIds, startLabel) {
      const uid = String(userId);
      const old = await getPlanById(planId, uid);
      if (!old) return null;

      const pending = old.blocks.filter((b) => !b.done);
      if (pending.length === 0) return getLatestPlan(uid);

      const keepSet = new Set(keepIds);
      let cursor = startLabel ?? formatClock(new Date());
      const kept = pending
        .filter((b) => keepSet.has(b.id))
        .map((b) => {
          const start = cursor;
          const end = addMinutesToLabel(start, b.durationMinutes);
          cursor = end;
          return {
            title: b.title,
            parentTask: b.parentTask,
            tip: b.tip,
            kind: b.kind,
            durationMinutes: b.durationMinutes,
            startLabel: start,
            endLabel: end,
          };
        });

      let createdPlan: FocusPlan | null = null;
      if (kept.length > 0) {
        createdPlan = await savePlan(uid, {
          title: old.title,
          brainDump: old.brainDump,
          energy: old.energy,
          availableMinutes: Math.max(
            15,
            Math.min(480, kept.reduce((n, b) => n + b.durationMinutes, 0))
          ),
          provider: old.provider,
          strategyNote: 'Carried over unfinished blocks from your previous session.',
          isPinned: false,
          blocks: kept,
        });
      }

      const toLater = pending.filter((b) => !keepSet.has(b.id));
      if (toLater.length > 0) {
        const { error: laterErr } = await client.from('later_tasks').insert(
          toLater.map((b) => ({
            user_id: uid,
            title: b.title,
            duration_minutes: Math.max(1, Math.min(480, b.durationMinutes)),
          }))
        );
        assertNoError(laterErr, 'Failed to move tasks to later list');
      }

      const pendingIds = pending.map((b) => b.id);
      if (pendingIds.length > 0) {
        const { error: delErr } = await client
          .from('blocks')
          .delete()
          .in('id', pendingIds)
          .eq('user_id', uid);
        assertNoError(delErr, 'Failed to clear carried-over blocks');
      }

      return createdPlan ?? getLatestPlan(uid);
    },

    async getStreakSummary(userId) {
      const uid = String(userId);
      const todayIso = isoDateOffset(0);
      const { data: checkinRows, error: checkinErr } = await client
        .from('user_daily_checkins')
        .select('day_iso, focus_minutes')
        .eq('user_id', uid);
      assertNoError(checkinErr, 'Failed to load check-ins');

      const byDay = new Map(
        ((checkinRows ?? []) as unknown as CheckinRow[]).map((c) => [
          c.day_iso,
          Number(c.focus_minutes),
        ])
      );

      const weekDots: DayDot[] = [];
      for (let offset = 6; offset >= 0; offset -= 1) {
        const iso = isoDateOffset(offset);
        const mins = byDay.get(iso) ?? 0;
        weekDots.push({
          label: shortWeekday(iso),
          date: iso,
          completed: mins > 0,
          isToday: offset === 0,
        });
      }

      let streakDays = 0;
      for (let offset = 0; offset < 60; offset += 1) {
        const iso = isoDateOffset(offset);
        if ((byDay.get(iso) ?? 0) > 0) {
          streakDays += 1;
        } else if (offset === 0) {
          continue;
        } else {
          break;
        }
      }

      const latest = await getLatestPlan(uid);
      const totalBlocks = latest ? latest.blocks.length : 0;
      const completedBlocks = latest ? latest.blocks.filter((b) => b.done).length : 0;

      return {
        streakDays,
        todayCounted: (byDay.get(todayIso) ?? 0) > 0,
        todayMinutes: byDay.get(todayIso) ?? 0,
        completedBlocks,
        totalBlocks,
        weekDots,
      };
    },
  };
}
