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

-- 2026-12-14: no logins. Players pick their name on the home page; their id is sent to the server
-- function, which trusts it. The game function is deployed with verify_jwt off.
create table public.players (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now(),
  constraint players_name_len check (char_length(btrim(name)) between 1 and 24)
);
create unique index players_name_key on public.players (lower(btrim(name)));
alter table public.players enable row level security;
create policy "anyone can list players" on public.players for select to anon, authenticated using (true);
create policy "anyone can add a player" on public.players for insert to anon, authenticated with check (char_length(btrim(name)) between 1 and 24);
insert into public.players (name) values ('Brendan'), ('Dan'), ('Riley');
alter table public.games drop constraint games_us_player_fkey;
alter table public.games drop constraint games_de_player_fkey;
alter table public.game_views drop constraint game_views_user_id_fkey;
alter table public.push_subs drop constraint push_subs_user_id_fkey;
create policy "anyone can read games" on public.games for select to anon using (true);
create policy "anyone can read views" on public.game_views for select to anon using (true);

-- 2026-12-14: games are started against a named player, who is invited to join (no codes).
alter table public.games add column if not exists invited_player uuid;
create index if not exists games_invited_player_idx on public.games(invited_player);

-- Acquire tables: see acquire.sql.
