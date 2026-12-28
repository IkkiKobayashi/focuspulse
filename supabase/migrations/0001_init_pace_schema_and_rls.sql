create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null check (char_length(trim(username)) >= 2 and char_length(trim(username)) <= 40),
  theme text not null default 'mint' check (theme in ('mint', 'peach', 'sky')),
  reduce_effects boolean not null default false,
  sound_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.plans (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  brain_dump text not null,
  energy text not null check (energy in ('low', 'medium', 'high')),
  available_minutes integer not null check (available_minutes between 1 and 480),
  provider text not null default 'local' check (provider in ('gemini', 'openai', 'local')),
  strategy_note text not null default '',
  is_pinned boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, user_id)
);

create table public.blocks (
  id bigint generated always as identity primary key,
  plan_id bigint not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  position integer not null default 0,
  title text not null,
  parent_task text not null default '',
  tip text not null default '',
  kind text not null check (kind in ('warmup', 'focus', 'break')),
  duration_minutes integer not null check (duration_minutes between 1 and 480),
  start_label text not null,
  end_label text not null,
  done boolean not null default false,
  completed_minutes integer not null default 0 check (completed_minutes >= 0),
  constraint blocks_plan_user_fkey foreign key (plan_id, user_id)
    references public.plans (id, user_id) on delete cascade
);

create table public.user_daily_checkins (
  user_id uuid not null references auth.users(id) on delete cascade,
  day_iso text not null check (day_iso ~ '^\d{4}-\d{2}-\d{2}$'),
  focus_minutes integer not null default 0 check (focus_minutes >= 0),
  primary key (user_id, day_iso)
);

create table public.parked_thoughts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  text text not null check (char_length(trim(text)) between 2 and 200),
  created_at timestamptz not null default now()
);

create table public.later_tasks (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  duration_minutes integer not null default 15 check (duration_minutes between 1 and 480),
  created_at timestamptz not null default now()
);

-- Indexes covering foreign keys, RLS ownership predicates, and sort patterns
create index plans_user_id_pinned_id_idx on public.plans (user_id, is_pinned desc, id desc);
create index blocks_plan_id_pos_idx on public.blocks (plan_id, position asc, id asc);
create index blocks_plan_user_fk_idx on public.blocks (plan_id, user_id);
create index blocks_user_id_idx on public.blocks (user_id);
create index parked_thoughts_user_id_id_idx on public.parked_thoughts (user_id, id desc);
create index later_tasks_user_id_id_idx on public.later_tasks (user_id, id desc);

-- Explicit role privileges (anon denied, authenticated scoped via RLS)
revoke all on table
  public.profiles,
  public.plans,
  public.blocks,
  public.user_daily_checkins,
  public.parked_thoughts,
  public.later_tasks
from anon;

grant select, insert, update, delete on table
  public.profiles,
  public.plans,
  public.blocks,
  public.user_daily_checkins,
  public.parked_thoughts,
  public.later_tasks
to authenticated;

-- Enable Row-Level Security on every exposed table
alter table public.profiles enable row level security;
alter table public.plans enable row level security;
alter table public.blocks enable row level security;
alter table public.user_daily_checkins enable row level security;
alter table public.parked_thoughts enable row level security;
alter table public.later_tasks enable row level security;

-- profiles policies
create policy "Users can view own profile"
  on public.profiles for select
  to authenticated
  using ( (select auth.uid()) = id );

create policy "Users can insert own profile"
  on public.profiles for insert
  to authenticated
  with check ( (select auth.uid()) = id );

create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using ( (select auth.uid()) = id )
  with check ( (select auth.uid()) = id );

create policy "Users can delete own profile"
  on public.profiles for delete
  to authenticated
  using ( (select auth.uid()) = id );

-- plans policies
create policy "Users can view own plans"
  on public.plans for select
  to authenticated
  using ( (select auth.uid()) = user_id );

create policy "Users can insert own plans"
  on public.plans for insert
  to authenticated
  with check ( (select auth.uid()) = user_id );

create policy "Users can update own plans"
  on public.plans for update
  to authenticated
  using ( (select auth.uid()) = user_id )
  with check ( (select auth.uid()) = user_id );

create policy "Users can delete own plans"
  on public.plans for delete
  to authenticated
  using ( (select auth.uid()) = user_id );

-- blocks policies
create policy "Users can view own blocks"
  on public.blocks for select
  to authenticated
  using ( (select auth.uid()) = user_id );

create policy "Users can insert own blocks"
  on public.blocks for insert
  to authenticated
  with check ( (select auth.uid()) = user_id );

create policy "Users can update own blocks"
  on public.blocks for update
  to authenticated
  using ( (select auth.uid()) = user_id )
  with check ( (select auth.uid()) = user_id );

create policy "Users can delete own blocks"
  on public.blocks for delete
  to authenticated
  using ( (select auth.uid()) = user_id );

-- user_daily_checkins policies
create policy "Users can view own daily checkins"
  on public.user_daily_checkins for select
  to authenticated
  using ( (select auth.uid()) = user_id );

create policy "Users can insert own daily checkins"
  on public.user_daily_checkins for insert
  to authenticated
  with check ( (select auth.uid()) = user_id );

create policy "Users can update own daily checkins"
  on public.user_daily_checkins for update
  to authenticated
  using ( (select auth.uid()) = user_id )
  with check ( (select auth.uid()) = user_id );

create policy "Users can delete own daily checkins"
  on public.user_daily_checkins for delete
  to authenticated
  using ( (select auth.uid()) = user_id );

-- parked_thoughts policies
create policy "Users can view own parked thoughts"
  on public.parked_thoughts for select
  to authenticated
  using ( (select auth.uid()) = user_id );

create policy "Users can insert own parked thoughts"
  on public.parked_thoughts for insert
  to authenticated
  with check ( (select auth.uid()) = user_id );

create policy "Users can update own parked thoughts"
  on public.parked_thoughts for update
  to authenticated
  using ( (select auth.uid()) = user_id )
  with check ( (select auth.uid()) = user_id );

create policy "Users can delete own parked thoughts"
  on public.parked_thoughts for delete
  to authenticated
  using ( (select auth.uid()) = user_id );

-- later_tasks policies
create policy "Users can view own later tasks"
  on public.later_tasks for select
  to authenticated
  using ( (select auth.uid()) = user_id );

create policy "Users can insert own later tasks"
  on public.later_tasks for insert
  to authenticated
  with check ( (select auth.uid()) = user_id );

create policy "Users can update own later tasks"
  on public.later_tasks for update
  to authenticated
  using ( (select auth.uid()) = user_id )
  with check ( (select auth.uid()) = user_id );

create policy "Users can delete own later tasks"
  on public.later_tasks for delete
  to authenticated
  using ( (select auth.uid()) = user_id );
