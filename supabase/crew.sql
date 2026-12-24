-- The Crew: a campaign crew (the same 3 or 4 people working through missions 1 to 50).
create table public.crew_crews (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  members jsonb not null,                          -- [{ pid, name }] in seating order
  pids uuid[] not null,
  progress jsonb not null default '{"reached": 1, "log": {}}', -- log: { "7": { attempts, distress, done } }
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index crew_crews_pids on public.crew_crews using gin (pids);
-- One row per sitting: a quick game, or a campaign crew's session.
create table public.crew_games (
  id uuid primary key default gen_random_uuid(),
  host uuid not null references public.players(id) on delete cascade,
  status text not null default 'waiting',          -- waiting | active | over | cancelled
  test boolean not null default false,
  crew_id uuid references public.crew_crews(id) on delete set null,
  mission int not null default 1,
  invites jsonb not null default '[]',
  pids uuid[] not null default '{}',
  seats jsonb,
  pub jsonb,                                       -- public table, including the event log
  waiting_pids uuid[] not null default '{}',       -- who the table is waiting on (several at once for questions)
  version int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index crew_games_pids on public.crew_games using gin (pids);
create table public.crew_hands (
  game_id uuid not null references public.crew_games(id) on delete cascade,
  seat int not null,
  pid uuid not null,
  cards jsonb not null,
  pre jsonb,  -- premoves queued by this seat: { play, take, comm }, played by the server when they can go
  updated_at timestamptz not null default now(),
  primary key (game_id, seat)
);
alter table public.crew_crews enable row level security;
alter table public.crew_games enable row level security;
alter table public.crew_hands enable row level security;
create policy "anyone can see crews" on public.crew_crews for select to anon, authenticated using (true);
create policy "anyone can see crew games" on public.crew_games for select to anon, authenticated using (true);
create policy "anyone can see crew hands" on public.crew_hands for select to anon, authenticated using (true);
alter publication supabase_realtime add table public.crew_games, public.crew_hands, public.crew_crews;
