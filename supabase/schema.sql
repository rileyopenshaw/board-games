-- Board Games: Undaunted Normandy
create table public.games (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  game_type text not null default 'undaunted-normandy',
  scenario int not null,
  us_player uuid references auth.users(id) on delete set null,
  de_player uuid references auth.users(id) on delete set null,
  us_name text,
  de_name text,
  status text not null default 'waiting',   -- waiting | active | over
  active_side text,
  phase text,
  round int,
  winner text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Full secret state (deck order etc). No policies: only the server function can read it.
create table public.game_state (
  game_id uuid primary key references public.games(id) on delete cascade,
  state jsonb not null,
  version int not null default 0
);

-- What each player is allowed to see.
create table public.game_views (
  game_id uuid not null references public.games(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  side text not null,
  view jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (game_id, user_id)
);

alter table public.games enable row level security;
alter table public.game_state enable row level security;
alter table public.game_views enable row level security;

create policy "players see their games" on public.games
  for select to authenticated
  using ((select auth.uid()) = us_player or (select auth.uid()) = de_player);

create policy "players see their own view" on public.game_views
  for select to authenticated
  using ((select auth.uid()) = user_id);

create index games_us_player_idx on public.games(us_player);
create index games_de_player_idx on public.games(de_player);
create index game_views_user_idx on public.game_views(user_id);

alter publication supabase_realtime add table public.game_views;
alter publication supabase_realtime add table public.games;
