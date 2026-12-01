-- Solo days and guest judges.
--
-- A solo day has one player as the only rater: they send no song that day and
-- rate everyone else's. A guest judge is someone who isn't a player: they sign
-- in with Google like everyone else, never send songs, and rate every song on
-- the days they're brought in for. With several judges on a day, the average of
-- their ratings decides it. Admins set both up per day on the calendar.

-- Guest judges are rows in players with role 'judge', so they sign in and rate
-- the same way players do. Everywhere a list of players is needed, judges are
-- left out.
alter table players
  add column role text not null default 'player' check (role in ('player', 'judge'));

create table solo_days (
  game_date date primary key,
  player_id uuid not null references players (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table judge_days (
  game_date date not null,
  judge_id uuid not null references players (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (game_date, judge_id)
);

alter table solo_days enable row level security;
alter table judge_days enable row level security;

-- The same in the test sandbox (only if the sandbox migration was run).
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'sandbox') then
    alter table sandbox.players
      add column if not exists role text not null default 'player' check (role in ('player', 'judge'));

    create table if not exists sandbox.solo_days (
      game_date date primary key,
      player_id uuid not null references sandbox.players (id) on delete cascade,
      created_at timestamptz not null default now()
    );

    create table if not exists sandbox.judge_days (
      game_date date not null,
      judge_id uuid not null references sandbox.players (id) on delete cascade,
      created_at timestamptz not null default now(),
      primary key (game_date, judge_id)
    );

    alter table sandbox.solo_days enable row level security;
    alter table sandbox.judge_days enable row level security;

    -- Cascade also empties any other sandbox table that points at these (like
    -- the reactions table from the emotes PR), whichever migration ran last.
    create or replace function sandbox.reset() returns void
    language sql set search_path = '' as $fn$
      truncate sandbox.settings, sandbox.availability, sandbox.day_themes, sandbox.themes,
        sandbox.solo_days, sandbox.judge_days,
        sandbox.ratings, sandbox.submissions, sandbox.songs, sandbox.players cascade;
    $fn$;

    revoke all on sandbox.solo_days, sandbox.judge_days from public, anon, authenticated;
    grant all on sandbox.solo_days, sandbox.judge_days to service_role;
    revoke all on function sandbox.reset() from public, anon, authenticated;
    grant execute on function sandbox.reset() to service_role;
  end if;
end;
$$;
