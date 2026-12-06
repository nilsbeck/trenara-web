# About

> **Disclaimer:** Trainara is an **unofficial, unaffiliated third-party client** for Trenara.
> It is not developed, endorsed, sponsored, or supported by Trenara in any way.
> You need a valid Trenara subscription for the official app to use it.
> All trademarks and product names belong to their respective owners.

Trainara is a personal project, primarily to learn building a web app with Svelte, TypeScript, and TailwindCSS.
Since I needed something worth working on, I decided to build a new UI for the best running app out there,
[Trenara](https://www.trenara.com). That client is called **Trainara**. The latest version of the app is always automatically deployed to [https://trenara-web.vercel.app](https://trenara-web-two.vercel.app).

## Goals

- Learn Svelte, TypeScript, and TailwindCSS
- Improve the Trenara experience for me (and frankly, any other trenara user)
- Have fun

## What does it do differently?

Currently, Trenara is a mobile app for iOS and Android written in Flutter.
It has some drawbacks, that this web app aims to improve and mitigate.

- It is a mobile app only, so it's not accessible from everywhere
  - It is a web app with a responsive design to work on any screensize
- It's loading times are too long. It takes approx. 4-6s to load the main screen and every other screen as well
  - Make the app blazing fast, by running API calls in parallel and caching data. ~~It is surely about 60% faster than the original app.~~ Trenara has finally sped up their own app since then, so the gap isn't nearly as dramatic anymore — but Trainara is still the faster of the two, thanks to the parallel loading and caching below.
  - Cached data is fetched again only when it is actually out of date — the plan is reworked overnight, and a session you change comes back from the change itself — so a tab opened each morning refreshes once and a tab left open for a week refreshes once a day. When it does refresh, it asks only for the weeks that can still change: a finished week is settled, so late in the month that is two of six, and a month you are browsing in the past costs nothing at all. It happens underneath: the calendar's refresh icon spins, and nothing on screen is taken away until something new has arrived.
- It does not give me the information I need at a glance since the dashboard is not informative
  - Make the (monthly!) calendar the center of the app, add goal and prediction data at the same time (on large screens, otherwise accessible via menu)
- Join data that belongs together (training, strength and nutrition details) but is currently split into multiple screens, each needing loading times.
  - Declutter the calendar data, by adding keeping things close but separated by context (using tabs, etc.)
- Remove/hide data that is distracting and not useful for me (graphs that are not useful, etc.)
  - I never needed a map view, or all the other data that trenara shows because I have it in Garmin Connect already. Especially the graph with the paces etc. is unintuitive (at best) to read.

## What is the status?

The core functionality is implemented. The app signs you in with your own Trenara account and reads
everything from the reverse-engineered Trenara API.

### One design, on every screen

- **A responsive design that works the same way on a phone, a tablet and a large monitor** — the
  same app throughout, laid out for the space it has rather than a desktop page squeezed onto a
  phone or a phone page stretched across a monitor.
- **Functions are grouped by what they mean to a runner, not by which API call they came from.** A
  session's setup arrives as a handful of separate Trenara endpoints; you get one panel. The day's
  training, strength and nutrition are three fetches; you get one day.
- **Fewer clicks, more at your fingertips.** Everything you actually need is on the screen you are
  already on: the settings you can change are chips on the session itself, the ones you have changed
  are marked, and rating, moving or deleting a session never leaves the calendar.
- **The app shows up at once, even on a slow connection.** Opened from the home screen on a weak
  signal, it draws its own frame and says your plan is loading within a moment, instead of leaving
  the splash screen up for the seconds the plan takes to arrive. The plan itself is never stored on
  the phone — what you see once it lands is always fresh.

### Your training month

- **A full monthly schedule** as the centre of the app — every week of the month fetched in parallel
  and merged into one calendar, with running, strength and nutrition on the same grid.
- **A calendar that fits a phone**: it opens folded to a single week on small screens, a tap on the
  month name folds or unfolds it anytime, and you swipe between weeks or months instead of hunting
  for arrows.
- **Training details** per day: the planned blocks, a shape bar of the session, and — once you have
  done it — your actual numbers next to the plan. A session you swapped to a ride, a swim or the
  elliptical is matched with that activity too, not only with a run. A day with two sessions shows
  both, one tap apart, each with what you recorded against it.
- **Activities**: everything else Trenara recorded that day — a second run, a swim, a ride on a rest
  day — gets its own tab, as cards that stay folded to one line each until you open one.
- **Trenara Intelligence**: when Trenara adjusts a planned session to your recent running load, its
  explanation sits above the training, as it does in the mobile app.
- **Strength sessions** with their exercises, and the **nutrition advice** and meal plan for the day,
  in the same place as the training instead of three screens away.
- **An automatic RPE feedback dialog**: a session you have run but not yet rated prompts for it by
  itself, with the details behind it blurred until you do. You can also rate one at any time from
  the training card.
- **Treadmill mode**: the session as step-by-step instructions with the current and next step on
  screen, swipeable, with the speeds in your own units.
- **A turnaround point** for out-and-back runs: a line across the plan at the halfway distance, so
  you are home as the session ends. It follows the cool-down when you remove or restore it, and when
  halfway falls inside a rep it turns before the rep, or halfway through a long one, leaning towards a
  shorter cool-down rather than a longer one, and says by how much.
- **Your plan offline, read-only**: with no connection the app opens on the dashboard as it was last
  loaded — the goal card with its graphs and predictions, and the calendar for this month and the
  next, with every session's blocks and coach notes — under one line saying it is offline and how
  old the data is. Nothing on it can be changed; "Retry", or simply refreshing, goes back to the live dashboard, and
  signing out removes the saved copy from the device.

### Changing a session

Everything Trenara lets you change about a planned training, gathered into one setup panel. What is
offered is decided by the coach's own flags on that session — options it has locked are simply not
shown.

- **Change the workout session** — swap it for another activity (cycling, mountain biking, indoor
  cycling, swimming, cross trainer, elliptical bike) and back to a run, or exchange it for a
  different session the coach accepts that day.
- **Change intensity, distance and cool-down**, in the steps the coach allows for that session.
- **Change the race pacing plan.**
- **Set your own race time goal** when your forecast has moved away from the goal you set months
  ago: on the race, pick your current forecast, Trenara's own time, or any time you type, and nudge
  it a second a kilometre at a time. Every split of the race plan is redrawn for that finish time,
  keeping the pacing plan's shape, here and on the offline plan. It is kept on this device only —
  your goal in Trenara does not change.
- **Change the shoes** you will run in, from your locker.
- **Set the terrain**: surface (road, athletics track, treadmill, dirt road, single track), the
  elevation band, and the climb in metres — which is checked against the session distance and tells
  you what that actually reads as per kilometre.
- **Move sessions to another date**, optionally shifting the rest of the plan with them.
- **Delete sessions.**
- **Add a training** on a free day, today or later: pick from the sessions Trenara offers for that
  day, and the week is fetched again so the plan around it is current.

### Goals and predictions

- **Current race predictions** across distances, readable at any distance with a slider rather than
  only the handful Trenara names.
- **Current goal predictions**, with the historic changes recorded over time, and a trend arrow on
  the goal card showing which way your pace has been moving over the last fortnight.
- **A race-day projection from your last 14 days**: the graph's dashed line and the "Projected on
  race day" figure carry your recent rate forward over the plan still to come, with the plan's own
  figure quoted beside it — and when there is no fortnight to measure, or the fortnight only won
  back ground lost earlier in the goal, the plan's forecast stands in and says why. Training in the
  last ten days before the race still counts, at a discount that fades to nothing on race day, so
  the line keeps falling through the final sessions instead of going flat.
- **10K progress over time** in a chart — the 10K prediction rather than the goal distance, so the
  series stays comparable across training blocks — with the kilometres still planned drawn in
  alongside it, even on days there isn't yet enough history for a forecast.
- **A second chart pricing your endurance**: what a long race costs you against your current 10K,
  in multiples of it rather than an abstract exponent, so a marathon block that builds endurance
  without moving your 10K still shows up as progress.
- **A goal archive** of everything you have trained for: period, target, final prediction, the
  race result once your watch has synced it, status.
  (This one may still be buggy.)
- **Share your goal progress with friends and family with a simple link.** Create one from the goal
  page and anyone who has it can see your goal card — the target, your progress, the prediction
  graph — with no account of their own. It carries no live connection to Trenara: what a friend sees
  is a copy taken the last time you opened Trainara, so it is exactly as fresh as your last visit,
  and the page says so plainly rather than pretending otherwise. Revoke it whenever you like.

### Staying in the loop

- **Chat with Walter**, across threads, with an unread badge on the bubble that clears once you have
  read it.
- **Trenara's in-app news**, with a badge that only ever counts items published since your first
  visit — new content gets noticed, the backlog stays quiet.

## What is the future?

- Improve dialog usages to change data
- Increase test coverage
- Keep the goal archive honest

## Disclaimer

Trainara is an unofficial, unaffiliated third-party client for [Trenara](https://www.trenara.com).
It is not affiliated with, endorsed by, or supported by Trenara. It is not a replacement for the
official app and does not grant access on its own: you need a valid Trenara subscription for the
official app to use it, and you sign in with your own Trenara account. It talks to a reverse-engineered
API and may break at any time. Use it at your own risk. For official support, please use the official
Trenara app.
