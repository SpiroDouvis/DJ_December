-- The gambling wheel. Once a day has its winner, each player who sent a song
-- that day can spin once. The server decides the result (30% win, 70% lose):
-- a win adds 1 to that day's score (which can steal the win), a loss takes 1
-- off the player's song on penalty_date, the next day whose results aren't out
-- yet. Spins can't be changed or taken back.

create table spins (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references players (id) on delete cascade,
  game_date date not null,
  won boolean not null,
  penalty_date date check (penalty_date is null or penalty_date > game_date),
  created_at timestamptz not null default now(),
  unique (player_id, game_date),
  check (won = (penalty_date is null))
);

create index spins_game_date on spins (game_date);
create index spins_penalty_date on spins (penalty_date);

alter table spins enable row level security;

-- The same in the test sandbox (only if the sandbox migration was run).
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'sandbox') then
    create table if not exists sandbox.spins (
      id uuid primary key default gen_random_uuid(),
      player_id uuid not null references sandbox.players (id) on delete cascade,
      game_date date not null,
      won boolean not null,
      penalty_date date check (penalty_date is null or penalty_date > game_date),
      created_at timestamptz not null default now(),
      unique (player_id, game_date),
      check (won = (penalty_date is null))
    );

    create index if not exists spins_game_date on sandbox.spins (game_date);
    create index if not exists spins_penalty_date on sandbox.spins (penalty_date);

    alter table sandbox.spins enable row level security;
    revoke all on sandbox.spins from public, anon, authenticated;
    grant all on sandbox.spins to service_role;

    -- Wipes every table in the sandbox, whichever migrations added them, so
    -- this keeps working whatever order the migrations are run in.
    create or replace function sandbox.reset() returns void
    language plpgsql set search_path = '' as $fn$
    declare
      tables text;
    begin
      select string_agg(format('sandbox.%I', tablename), ', ')
        into tables
        from pg_catalog.pg_tables
        where schemaname = 'sandbox';
      if tables is not null then
        execute 'truncate ' || tables || ' cascade';
      end if;
    end;
    $fn$;

    revoke all on function sandbox.reset() from public, anon, authenticated;
    grant execute on function sandbox.reset() to service_role;
  end if;
end;
$$;
