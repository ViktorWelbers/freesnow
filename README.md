# FreeSnow

Free snow forecasts for European ski areas: snow totals for days 1–5 / 6–10 /
11–15, a **powder rating** per day, weather, and a detailed resort page.
Built on open weather-model data. Everything runs in the browser, with no backend and no API keys.

## Features

- **Favorites** with four views:
  - *Snow Totals*: window totals and 15 daily bars
  - *Daily Snow*: daily numbers
  - *Powder*: Great / Good / Fair for morning, midday and afternoon
  - *Weather*: icon, high/low, wind and freezing level for 10 days
- Per card: current conditions, base depth, last 5 days of snow, next storm.
  Edit mode to reorder or remove resorts. Refresh.
- **Resort page**: past 5 days plus 15-day chart, powder rating strip, storm
  outlook with its best powder window, 72-hour hourly chart, daily table, a
  comparison of the individual models and the ensemble, and a manual
  base-depth override.
- **Explore**: search any place, pick a forecast elevation, add to favorites.
- **Phone**: installable web app (manifest, icon, offline shell). Without a
  connection it shows the last forecast.

## How the forecast is made

- **Days**: a day is the previous night plus the day (18:00 → 18:00), which
  is what matters for skiing.
- **Days 1–7**: average of ECMWF, GFS, ICON, UKMO, Météo-France and GEM,
  using whichever models cover each day.
- **Days 8–15**: the 51-member **ECMWF ensemble** fades in (25% on day 8,
  100% from day 11). It rescales the *amount* only. Timing and rain still come
  from the regular models, because an ensemble average smears a storm across
  several days. Window tooltips show the ensemble's 10–90% range.
- **Snow ratio**: Open-Meteo turns water into snow at a fixed 7:1. We convert
  back to water and apply a temperature-based (Kuchera-style) ratio instead:
  about 8:1 near 0 °C and 20:1 at −10 °C.
- **Bar colors**: blue = under 15 cm, orange =
  15 cm or more, purple = rain or mixed precipitation on the mountain. Purple
  means the snow level (freezing level − 300 m) is above the resort's
  `baseElevation` (its lowest regularly skied terrain), or it rains at the
  forecast point, for at least 25% of the day's precipitation. A 5-day total
  is purple if any of its days is, else orange if any day is, else blue.
- **Powder rating** (`POWDER_CONFIG` in `src/snow.ts`): each part of the
  day is rated from the fresh
  snow since 16:00 the evening before, the snow ratio, wind over the past
  6 hours, temperature, rain, and the previous 3 days' snow.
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
src/snow.ts            windows, snow-quality classification, storm detection
src/resorts.ts         built-in resorts
src/storage.ts         favorites (ordered), custom resorts, base-depth overrides
src/state.ts           in-memory app state
src/main.ts            hash router + event handling
src/views/*.ts         favorites, detail, explore, shared charts
src/ui/*.ts            formatting, flags, SVG icons
```

## Disclaimer

FreeSnow is an independent personal project. It is not affiliated with or
endorsed by any commercial snow-forecast service. Forecasts are automated model
estimates without human review. Don't use them for avalanche or safety
decisions; check the official avalanche bulletin.

Weather data: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). The free API
is for non-commercial use.
