-- Emote reactions on songs. Any player can tap emotes on songs that are out for
-- rating or revealed (never their own, so a reaction can't give away whose song
-- it is). Each player can put each emote on a song once; tapping it again takes
-- it off. Which emotes exist is up to the app, so new ones need no migration.
--
-- The Hall of Fame needs no table: the app works it out from revealed ratings.

create table reactions (
  submission_id uuid not null references submissions (id) on delete cascade,
  player_id uuid not null references players (id) on delete cascade,
  emote text not null check (length(emote) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (submission_id, player_id, emote)
);

create index reactions_submission on reactions (submission_id);

create function reactions_not_own_song() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.submissions s where s.id = new.submission_id and s.player_id = new.player_id
  ) then
    raise exception 'players cannot react to their own song' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger reactions_not_own_song
  before insert or update on reactions
  for each row execute function reactions_not_own_song();

alter table reactions enable row level security;

-- The same table in the test sandbox.
create table sandbox.reactions (
  submission_id uuid not null references sandbox.submissions (id) on delete cascade,
  player_id uuid not null references sandbox.players (id) on delete cascade,
  emote text not null check (length(emote) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (submission_id, player_id, emote)
);

create index reactions_submission on sandbox.reactions (submission_id);

create function sandbox.reactions_not_own_song() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from sandbox.submissions s where s.id = new.submission_id and s.player_id = new.player_id
  ) then
    raise exception 'players cannot react to their own song' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger reactions_not_own_song
  before insert or update on sandbox.reactions
  for each row execute function sandbox.reactions_not_own_song();

alter table sandbox.reactions enable row level security;
revoke all on sandbox.reactions from public, anon, authenticated;
grant all on sandbox.reactions to service_role;

-- Wiping the sandbox now clears reactions too. Cascade also clears any other
-- sandbox table that points at these, whichever order migrations are run in.
create or replace function sandbox.reset() returns void
language sql set search_path = '' as $$
  truncate sandbox.settings, sandbox.availability, sandbox.day_themes, sandbox.themes,
    sandbox.reactions, sandbox.ratings, sandbox.submissions, sandbox.songs, sandbox.players cascade;
$$;
