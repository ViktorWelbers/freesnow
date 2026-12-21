# FreeSnow

Free snow forecasts for European ski areas: snow totals for days 1–5 / 6–10 /
11–15, a **powder rating** per day, weather, and a detailed resort page.
Built on open weather-model data. Everything runs in the browser, with no backend and no API keys.

## Features

- **Favorites** with three views:
  - *Snow Totals*: window totals and 15 daily bars
  - *Snow quality*: Great / Good / Fair for morning, midday and afternoon
  - *Weather*: icon, high/low, wind and freezing level for 10 days
- Per card: current conditions, base depth, last 5 days of snow, next snowfall.
  Edit mode to reorder or remove resorts. Refresh.
- **Measured 24 h** (Tyrol and the Arlberg): the 24-hour change in snow depth,
  median of up to 5 stations within 15 km and 500 m of the forecast
  elevation. It's new snow minus settling, so it reads a bit low. Switzerland's
  SLF stations can't be read from a browser, so other areas show model values only.
- **Avalanche danger**: the current EAWS danger level on every card, and on
  the resort page a banner plus a panel with today and tomorrow, elevation
  split, avalanche problems with aspects, and a link to the full bulletin.
- **Resort page**: past 5 days plus 15-day chart, snow quality strip,
  wind strip (gusts and what they mean for the lifts), 72-hour hourly chart, a day/night
  forecast (12-hour snowfall with likely range, snow ratio, temperature,
  sky), a daily details table, a
  comparison of the individual models and the ensemble, and a manual
  base-depth override.
- **Explore**: search any place and add it. Results are re-ranked for skiing
  (exact name, then mountain elevation), `Alta, Utah` or `Alta Utah` narrow by
  state or country, and a few resorts map to their town (Jackson Hole → Teton
  Village). The forecast elevation is suggested
  from the terrain around it (60% of the way from the village to the high
  ground within 6 km) and can be changed later on the resort page.
- **Phone**: installable web app (manifest, icon, offline shell). Without a
  connection it shows the last forecast.

## How the forecast is made

- **Days**: a forecast day is the day plus the night after (06:00 → 06:00),
  the Day and Night rows of the daily table. Past bars are labelled like a
  resort's morning snow report: "Mon" is the 24 hours to Monday 06:00.
- **Days 1–7**: average of ECMWF, GFS, ICON, UKMO, Météo-France and GEM,
  using whichever models cover each day.
- **Days 8–15**: the 51-member **ECMWF ensemble** fades in (25% on day 8,
  100% from day 11). It rescales the *amount* only. Timing and rain still come
  from the regular models, because an ensemble average smears a storm across
  several days. Window tooltips show the ensemble's 10–90% range.
- **Snow ratio**: Open-Meteo turns water into snow at a fixed 7:1. We convert
  back to water and apply a temperature-based ratio instead:
  8:1 at 0 °C, about 12:1 at −5 °C and 16:1 at −10 °C. "Rain" from a model
  whose terrain sits below the mountain is counted as snow when the forecast
  point is at or below 0 °C.
- **Bar colors**: blue = under 15 cm, orange =
  15 cm or more, purple = rain or mixed precipitation on the mountain. Purple
  means the snow level (freezing level − 300 m; the freezing level is the
  lower of the model's and the one implied by the temperature at the forecast
  point) is above the resort's
  `baseElevation` (its lowest regularly skied terrain). Each hour counts by
  how much of the mountain between base and forecast point gets rain (all of
  it when it rains at the forecast point); purple when that is at least 25%
  of the day's precipitation. A 5-day total
  is purple if any of its days is, else orange if any day is, else blue.
- **Powder rating** (`POWDER_CONFIG` in `src/snow.ts`): each part of the
  day is rated from the snow of the last 24 hours (15 cm+ alone makes it
  great), the snow ratio, wind over the past
  6 hours, temperature, rain, and the previous 3 days' snow.
- **Avalanche danger** (`src/avalanche.ts`): ratings for all of Europe come
  from one small EAWS file per day (`static.avalanche.report/eaws_bulletins`).
  A resort is matched to its micro-region once: built-ins are hard-coded,
  other places are found by point-in-polygon in their country's region file
  (`regions.avalanches.org`, state first: Vorarlberg → AT-08, Tirol → AT-07)
  and cached. A bulletin runs 17:00 → 17:00, so after 17:00 tomorrow's is
  shown. Problems come from the regional bulletin, or for Switzerland from the
  SLF API.
- Forecasts are computed at mid-mountain or summit elevation, never the valley.
  Base depth comes from the `best_match` model unless you enter a reported value.

## On your phone

The app is static, so any static host works.

- **GitHub Pages**: push to a GitHub repo, and `.github/workflows/deploy.yml`
  builds and deploys on every push to `main`. In the repo settings, set
  Pages → Source to "GitHub Actions". Then open the URL on your phone and use
  Share → **Add to Home Screen**.
- **Same Wi-Fi, no hosting**: run `npm run build && npx vite preview --host`
  and open `http://<your-mac-ip>:4173` on the phone. This only works while
  your Mac is running.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173 (or --port 5180 if taken)
npm run build    # static output in dist/
```

Smoke tests (live API):

```bash
./node_modules/.bin/esbuild scripts/verify-logic.mts --bundle --format=esm --platform=node --outfile=/tmp/vl.mjs && node /tmp/vl.mjs
./node_modules/.bin/esbuild scripts/verify-cache.mts --bundle --format=esm --platform=node --outfile=/tmp/vc.mjs && node /tmp/vc.mjs
```

## Layout

```
src/api.ts             Open-Meteo: blend + weather requests, request queue/retry, cache, geocoding
src/avalanche.ts       EAWS danger: region lookup, ratings, regional bulletin
src/observed.ts        measured 24 h snow + depth from nearby Tyrol stations
src/snow.ts            windows, snow-quality classification, storm detection
src/resorts.ts         built-in resorts
src/storage.ts         favorites (ordered), custom resorts, base-depth overrides
src/state.ts           in-memory app state
src/main.ts            hash router + event handling
src/views/*.ts         favorites, detail, explore, shared charts
src/ui/*.ts            formatting, flags, SVG icons
```

## Disclaimer

On first launch the app shows a short disclaimer that must be accepted
(`AVY_TERMS_VERSION` in `src/storage.ts`; bump it to ask again after material
changes). The full text is at `#/terms` (`src/views/terms.ts`).

FreeSnow is an independent personal project. It is not affiliated with or
endorsed by any commercial snow-forecast service. Forecasts are automated model
estimates without human review. The avalanche section is a summary of the
official bulletins; don't use it, or the forecasts, for avalanche or safety
decisions without reading the full bulletin.

Weather data: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). The free API
is for non-commercial use. Avalanche data: the European avalanche warning
services via [EAWS](https://www.avalanches.org/) and the
[SLF](https://www.slf.ch/). Measured snow: the station network of the Tyrol
avalanche warning service ([lawinen.report](https://lawinen.report/)).
