# SobhyIPTV — TizenBrew app module for Samsung TVs

An Arabic (RTL) TV dashboard for Samsung Tizen TVs, installed through [TizenBrew](https://github.com/reisxd/TizenBrew).

It ships with **no IPTV subscription, playlist or credentials**. It only plays the Xtream Codes or M3U subscription you enter yourself.

## Features

- **IPTV player** for your own Xtream Codes / M3U subscription: live channels with guide and catch-up, movies, series, resume, seek, audio and subtitle tracks, picture size, speed, sleep timer, favourites, recent channels, several saved subscriptions, parental lock.
- **Home**: slideshow of newly added movies and series, continue watching, "on now" on your favourite channels, today's matches, headlines.
- **Title details**: ratings (TMDB, IMDb, Rotten Tomatoes), the trailer playing quietly behind, cast with photos, similar titles that are on your own server.
- **Smart search** across channels, movies, series and free channels: any part of a word, Arabic letter forms (أ/ا/إ, ة/ه, ى/ي) and small typos.
- **Football**: matches by day, follow a team, a heads-up before kickoff that opens the channel in one press, a goal banner over whatever is playing, league tables and top scorers.
- **Today strip**: prayer times, weather, gold and US dollar prices.
- **Radio**: Quran radio, Egyptian and Arabic stations; keeps playing on other screens and with the screen turned off.
- **Phone**: set up the subscription and use the phone as a remote (navigation and typing) over the same Wi-Fi, protected by a PIN shown on the TV.
- **Follow-us banner** for the owner's channels, with editable text, username, timing and position.
- **Libraries**: Action, Horror and Top Rated, built from your own movies and ranked by rating weighted by the number of votes (a 9.0 from 20 votes does not beat an 8.4 from half a million).
- **Tonight's picks**: three movies a day chosen from the kinds of movies you watch.
- **Kids profile**: a simple screen with cartoon channels, movies and series only; leaving it needs the parental PIN.
- **Bottom bar: news or ads**. News is the default. Switch it to ads in settings; ads glow as they scroll. Ads you add on the TV or from the phone page show on that TV. Ads in `ads.json` in this repository show on every TV that runs the app (checked every 30 minutes). Ads are plain text only: links, HTML and scripts in the file are ignored.
- Four themes with different layouts, Arabic fonts per theme, reduced-motion option.

## Data sources (free, no paid key)

| What | Source | Key |
| --- | --- | --- |
| Matches, tables, scorers, club logos | ESPN public site API | none |
| Free channels | iptv-org public playlists | none |
| Prayer times | Aladhan (Egyptian General Authority method) | none |
| Weather, city search | Open-Meteo | none |
| US dollar rate | open.er-api.com | none |
| Gold price | gold-api.com | none |
| Radio stations | radio-browser.info | none |
| Ratings, cast photos, trailers | TMDB, OMDb | free keys you enter in Settings |

## Install

1. Turn on Developer Mode on the TV and install TizenBrew with TizenBrew Installer (signing in with your Samsung account is needed on Tizen 7 and newer).
2. Put this folder in a **public GitHub repository** (for example `yourname/sobhyiptv`).
3. TizenBrew → Module Manager → **Add GitHub Module** → `yourname/sobhyiptv`.
4. Open SobhyIPTV from TizenBrew and add your subscription from Settings → Account (or scan the QR code with your phone).

TizenBrew fetches GitHub modules through jsDelivr, which can cache for a while; tagging a release (`yourname/sobhyiptv@2.1.0`) avoids the wait.

## Editing ads for everyone

Edit `ads.json` on GitHub (pencil icon, then *Commit changes*):

```json
{ "ads": [ { "text": "Your ad text", "from": "2027-01-01", "to": "2027-01-31" } ] }
```

`from` and `to` are optional. The app never stores a GitHub token, so the TV can't change this file; only someone signed in to the repository can.

## Structure

- `app/` — the TV interface (plain JavaScript, no build step).
- `service/service.js` — runs inside TizenBrew: a local proxy on `127.0.0.1:8085` (CORS, playlist rewriting, big-list search) and the phone page on port `8086` (subscription setup and remote, PIN protected).

## Licences

Code: MIT. Bundled: hls.js (Apache-2.0), mpegts.js (Apache-2.0), qrcode-generator (MIT), fonts IBM Plex Sans Arabic, Readex Pro, Cairo and Tajawal (SIL Open Font License 1.1, licence files in `app/fonts`). Social icons are drawn from the CC0 Simple Icons shapes; TikTok, YouTube and Facebook are trademarks of their owners and are used only to link to the owner's own profiles.
