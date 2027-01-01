-- Sky Team: two pilots landing a plane together. Seat 0 is the Pilot, seat 1 the Co-Pilot.
create table public.sky_games (
  id uuid primary key default gen_random_uuid(),
  host uuid not null references public.players(id) on delete cascade,
  status text not null default 'waiting',          -- waiting | active | over | cancelled
  test boolean not null default false,
  scenario text not null default 'YUL',
  invites jsonb not null default '[]',             -- [{ pid, name, status, seat }]
  pids uuid[] not null default '{}',
  seats jsonb,
  pub jsonb,                                       -- the public cockpit, including the event log
  waiting_pids uuid[] not null default '{}',
  version int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sky_games_pids on public.sky_games using gin (pids);
-- The dice behind each screen.
create table public.sky_dice (
  game_id uuid not null references public.sky_games(id) on delete cascade,
  seat int not null,
  pid uuid not null,
  dice jsonb not null default '[]',
  updated_at timestamptz not null default now(),
  primary key (game_id, seat)
);
-- Which airports each pair has landed at.
create table public.sky_landings (
  pair text not null,                              -- the two player ids, sorted and joined
  scenario text not null,
  wins int not null default 0,
  tries int not null default 0,
  primary key (pair, scenario)
);
alter table public.sky_games enable row level security;
alter table public.sky_dice enable row level security;
alter table public.sky_landings enable row level security;
create policy "anyone can see sky games" on public.sky_games for select to anon, authenticated using (true);
create policy "anyone can see sky dice" on public.sky_dice for select to anon, authenticated using (true);
create policy "anyone can see sky landings" on public.sky_landings for select to anon, authenticated using (true);
alter publication supabase_realtime add table public.sky_games, public.sky_dice;
