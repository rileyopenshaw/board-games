-- Acquire: one row per game. Everything on the table is public (money and stock are open in this game).
create table public.acq_games (
  id uuid primary key default gen_random_uuid(),
  host uuid not null references public.players(id) on delete cascade,
  status text not null default 'waiting',          -- waiting | active | over | cancelled
  test boolean not null default false,             -- one person plays every seat
  invites jsonb not null default '[]',             -- [{ pid, name, status: host | invited | accepted | declined }]
  pids uuid[] not null default '{}',               -- everyone invited, for lobby lookups
  seats jsonb,                                     -- [{ pid, name }] once started
  pub jsonb,                                       -- public game state, including the event log
  waiting_pid uuid,                                -- whose decision the game is waiting on
  version int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index acq_games_pids on public.acq_games using gin (pids);
-- Each seat's building tiles.
create table public.acq_hands (
  game_id uuid not null references public.acq_games(id) on delete cascade,
  seat int not null,
  pid uuid not null,
  tiles jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (game_id, seat)
);
-- The face-down tile pile. No read policy on purpose: only the server sees it.
create table public.acq_secret (
  game_id uuid primary key references public.acq_games(id) on delete cascade,
  bag jsonb not null
);
alter table public.acq_games enable row level security;
alter table public.acq_hands enable row level security;
alter table public.acq_secret enable row level security;
create policy "anyone can see acquire games" on public.acq_games for select to anon, authenticated using (true);
create policy "anyone can see acquire hands" on public.acq_hands for select to anon, authenticated using (true);
alter publication supabase_realtime add table public.acq_games, public.acq_hands;

-- The table as it stood before a sent merger, so its sender can take it back until someone else moves.
alter table public.acq_secret add column if not exists undo jsonb;
