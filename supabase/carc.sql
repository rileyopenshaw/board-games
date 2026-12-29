-- Carcassonne: one row per game. The board, meeples, scores and the tile being placed are public.
create table public.carc_games (
  id uuid primary key default gen_random_uuid(),
  host uuid not null references public.players(id) on delete cascade,
  status text not null default 'waiting',          -- waiting | active | over | cancelled
  test boolean not null default false,             -- one person plays every seat
  river boolean not null default false,            -- start with the river tiles
  invites jsonb not null default '[]',             -- [{ pid, name, status: host | invited | accepted | declined }]
  pids uuid[] not null default '{}',
  seats jsonb,                                     -- [{ pid, name, color }] once started
  pub jsonb,                                       -- public game state, including the event log
  waiting_pid uuid,
  version int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index carc_games_pids on public.carc_games using gin (pids);
-- The face-down tile stacks. No read policy on purpose: only the server sees the order.
create table public.carc_secret (
  game_id uuid primary key references public.carc_games(id) on delete cascade,
  bag jsonb not null
);
alter table public.carc_games enable row level security;
alter table public.carc_secret enable row level security;
create policy "anyone can see carcassonne games" on public.carc_games for select to anon, authenticated using (true);
alter publication supabase_realtime add table public.carc_games;
