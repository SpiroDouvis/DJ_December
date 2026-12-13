# DJ December

A song a day, rated by your friends. Every day in December each player sends one
song, rates everyone else's from 1 to 10 (half points allowed), and the song with
the highest total wins the day.

## How a day works

- A day opens at **5:00 AM MST** and runs until 4:59 AM the next morning. All dates are MST (UTC-7).
- Paste a Spotify or Apple Music song link. The app finds the same song on the other
  service through [song.link](https://odesli.co) (and the iTunes search for Apple Music), so
  every song opens on the service each player picked under "Listen on" in their account menu,
  whichever service it was sent from. If a song couldn't be matched when it was sent, the app
  keeps looking in the background, and meanwhile the button searches the player's service for it.
- Songs are anonymous until the day is revealed. You can rate songs as they arrive and
  change your rating until the reveal.
- There's no deadline. A day reveals once every player has sent a song and rated all the
  others. Until then, the page shows who it's waiting on.
- Miss a day and you owe that song. Late songs go in oldest day first, and each one
  belongs to the day it was missed.
- A tie for the top starts a tiebreak: the tied players each send another song and only
  the other players rate them. If everyone tied, the round repeats with everyone. Tiebreaks
  repeat until there's one winner.

- Once a day has its winner, everyone who sent a song can spin the gambling wheel once for
  that day. The server picks the result: 30% of spins add 1 to that day's score, and if that
  puts the spinner strictly ahead of whoever holds the day, they take it (wins count in the
  order they're spun, so drawing level isn't enough). The other 70% take 1 off the player's
  next song, on the next day whose results aren't out yet (usually tomorrow), which can change
  who wins or ties that day. There are no spins on the season's last day, since there's no
  next song to bet. A solo day's rater sent no song, so they don't spin for it, and on a guest
  judge day the +1 or -1 goes on the judges' average. The Test tab can spin for fake players,
  with real or forced odds.

- Themes come from the pool of ideas players add on the Ideas page. Admins assign them to
  days on the Calendar, by dragging ideas onto days or tapping a day and picking from a
  list. Only days an admin themes have a theme, and everyone can see them ahead of time.

- The Calendar tab shows the whole season and updates live. Days a player still owes a
  song or ratings for are outlined in red with a "!", and tapping one lets them catch up.
  Tapping a past day shows the winner and every rating; tapping a future day lets them
  queue a song for it (it goes in when the day opens). Giving a day a new theme drops
  songs already queued for it.

- **Solo days**: an admin can make a day one player's solo day from the Calendar. That
  player doesn't send a song; everyone else sends one for them, and the solo player is the
  only one who rates. Ties go to a tiebreak that the solo player rates again.

- **Guest judges**: admins add guest judges (people who aren't players) on the Admin page,
  then bring them in on a day from the Calendar. On a judge day every player sends a song
  as usual, but only the judges rate, and with several judges the average of their
  ratings decides it. Judges sign in with Google like players (add them as Google OAuth
  test users too). They rate on the days they judge, and can look at (but not change) the
  Calendar and Stats.
- **Lock-in**: on solo and guest judge days the rater's ratings are drafts until they press
  "Lock in my ratings" and confirm. Only locked-in ratings count, and they can't change after.
- **Playlist**: every song sent so far, day by day. Who sent a song stays hidden until that
  day's results are out, and songs queued for later days aren't listed.
- **Ranking by hand**: once a day's ratings are in, an admin can set its final ranking on the
  Calendar. Their 1st place is the day's winner everywhere (wins, Stats, Hall of Fame), and
  the gambling wheel closes for that day.

- The Stats tab shows wins, average ratings given and received, a grid of who rates whom,
  and each player's biggest fan and toughest critic. Only revealed days count.

- The Hall of Fame tab collects every song that averaged 8.5 or higher from everyone who rated
  it. Songs get in automatically when their day's results come out, tiebreak songs included.

- Tap the smiley under any song to react with an emote (🔥 🐐 🕺 😭 💀 and more). Tap a chip to
  add or take back yours, and hover it to see who sent it. You can't react to your own song, so
  reactions never give away whose song is whose before the reveal.

## Stack

- [Next.js](https://nextjs.org) (App Router), deployed to Netlify or Vercel.
- [Supabase](https://supabase.com) for Postgres and Google sign-in.
- Pages listen on a public Supabase Realtime broadcast channel that only ever says
  "something changed", then re-fetch from the server.
- The browser never reads the database. Server code reads and writes with the secret
  key, and every table has row level security turned on with no public policies.

## Setup

1. **Supabase.** Create a free project, then run
   each file in [`supabase/migrations`](supabase/migrations) in the SQL editor, oldest first.
2. **Google sign-in.** In Supabase, go to Authentication > Sign In / Providers > Google and
   follow the steps there to create a Google OAuth client. Under Authentication > URL
   Configuration, set the Site URL to your site's address and add
   `https://<your-site>/auth/callback` (and `http://localhost:3000/auth/callback` for local
   development) to the redirect URLs.
3. **Environment variables.** Copy `.env.example` to `.env.local` and fill it in. Set the same
   variables on your host. Put your own email in `ADMIN_EMAILS`. You're added as an admin
   the first time you sign in, and you can then add the other players on the Admin page.
4. **Deploy.** Connect the GitHub repo to Netlify (or Vercel). Both detect Next.js automatically.

To run locally:

```bash
npm install
npm run dev     # http://localhost:3000
npm test        # game rule tests
```

### Test rounds

Admins get a **Test** tab for playing a pretend game before the real one: pick how many fake
players and days, then move the clock a day at a time, switch which player you're playing as,
and have the others send songs and rate (randomly, or all 7s to force a tiebreak). Every page
shows the test game while you're in it, with a banner on top, and only for you.

Test rounds live in a separate `sandbox` schema, so they never touch real players, songs,
ratings, day themes or theme ideas (ideas are copied in, so drawing one in a test doesn't mark
the real one as used). To turn it on, run the `test_sandbox` migration and add `sandbox` to the
exposed schemas under Project Settings > Data API in Supabase.

To try a trial season before December, set `SEASON_START` (for example `2026-11-20`) and
`SEASON_DAYS`.
