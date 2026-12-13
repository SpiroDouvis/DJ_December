-- Lock-in for solo and guest judge days, and rankings set by hand by admins.
--
-- rating_locks: on a solo or guest judge day, the rater's ratings are drafts
-- until they lock in that round. Only locked-in ratings count toward results.
--
-- rank_overrides: an admin can set a day's final ranking by hand once its
-- ratings are in. Rank 1 is the day's winner; wins, stats and the Hall of Fame
-- follow it. Clearing a day's rows goes back to the ranking the ratings give.
--
-- Run after 20261201180000_gamble_spins.sql.

create table rating_locks (
  game_date date not null,
  round int not null check (round >= 1),
  rater_id uuid not null references players (id) on delete cascade,
  locked_at timestamptz not null default now(),
  primary key (game_date, round, rater_id)
);

create table rank_overrides (
  submission_id uuid primary key references submissions (id) on delete cascade,
  game_date date not null,
  rank int not null check (rank >= 1),
  created_at timestamptz not null default now()
);

create index rank_overrides_game_date on rank_overrides (game_date);

alter table rating_locks enable row level security;
alter table rank_overrides enable row level security;

-- Ratings given before lock-in existed shouldn't turn back into drafts, or days
-- that already have results would go back to waiting. So anyone who has
-- already rated every song in a round counts as locked in for it.
insert into rating_locks (game_date, round, rater_id)
select s.game_date, s.round, r.rater_id
from ratings r
join submissions s on s.id = r.submission_id
group by s.game_date, s.round, r.rater_id
having count(*) >= (
  select count(*) from submissions o
  where o.game_date = s.game_date and o.round = s.round and o.player_id <> r.rater_id
)
on conflict do nothing;

-- The same in the test sandbox (only if the sandbox migration was run).
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'sandbox') then
    create table if not exists sandbox.rating_locks (
      game_date date not null,
      round int not null check (round >= 1),
      rater_id uuid not null references sandbox.players (id) on delete cascade,
      locked_at timestamptz not null default now(),
      primary key (game_date, round, rater_id)
    );

    create table if not exists sandbox.rank_overrides (
      submission_id uuid primary key references sandbox.submissions (id) on delete cascade,
      game_date date not null,
      rank int not null check (rank >= 1),
      created_at timestamptz not null default now()
    );

    create index if not exists rank_overrides_game_date on sandbox.rank_overrides (game_date);

    alter table sandbox.rating_locks enable row level security;
    alter table sandbox.rank_overrides enable row level security;
    revoke all on sandbox.rating_locks, sandbox.rank_overrides from public, anon, authenticated;
    grant all on sandbox.rating_locks, sandbox.rank_overrides to service_role;
    -- sandbox.reset() (from the gambling wheel migration) empties every sandbox
    -- table, so these are covered without changing it.
  end if;
end;
$$;
