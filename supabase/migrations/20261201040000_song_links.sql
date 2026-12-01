-- Song links on every service. When a song was sent while song.link was down, or
-- before it had matched the song on the other service, the app looks again in
-- the background and fills in the missing link. links_retry_at is when it may
-- look again, so a song that really isn't on one service isn't looked up on
-- every page load.

alter table public.songs add column if not exists links_retry_at timestamptz;

-- The test round sandbox has its own songs table (skipped if it isn't set up).
alter table if exists sandbox.songs add column if not exists links_retry_at timestamptz;
