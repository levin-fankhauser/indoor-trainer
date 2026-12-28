# Indoor Trainer

Desktop application for indoor cycling training (including sport-specific **Cycle-Ball** workouts, 2 × 7 min match duration) — built for **Elite Rivo (FTMS)**, **Zwift Ride**, and optional BLE heart rate monitors on macOS.

## Features

- **BLE Hardware Layer & Auto-Connect**
  - **Smart Trainer (FTMS `0x1826`):** Live power (W), cadence (RPM), speed, calculated torque (Nm), and a serialized Control Point write queue with command coalescing (`ERG`, `Slope`/`Simulation`, `Resistance`).
  - **Zwift Ride (`0xFC82`):** `RideOn` handshake, 16-button bitmask, analog brake/steering levers (with hysteresis), and Master/Slave detection including 1-click Master switching.
  - **Heart Rate (`0x180D`):** Direct pairing with automatic fallback to FTMS HR bridging.
  - **Configurable Mapping & Virtual Shifting:** Context-aware button bindings (*Ride* / *Menu*) with Learn mode, editable virtual gear profile, sprint macro, and 3-level handlebar navigation (Sidebar ↔ Screen Content ↔ Modals).
- **Workout Engine & Presets**
  - Drift-free 1 Hz loop (`performance.now()`), automatic **ERG ↔ Slope pre-switch** before sprints, audio cues (Web Audio API and optional `speechSynthesis`), and a high-contrast fullscreen HUD.
  - Built-in presets: **Torque Acceleration Sprints**, **Cycle-Ball Match Simulator (Fixed & Reactive)**, **Tournament Simulation**, **Zone 2**, **Sweetspot**, **Over-Under**, and **FTP Tests (20 min & Ramp)** with automatic training zone calculation.
- **History, Metrics & `.fit` Export**
  - Local 1 Hz session storage in SQLite (`better-sqlite3` + Drizzle ORM, WAL mode).
  - **Power-Duration Curve (PDC)** focused on the Cycle-Ball-relevant range (**5 s – 7 min**), timeframe filter (`30 Days` / `90 Days` / `All`), **Watts / W/kg** toggle, and session comparison.
  - Session detail view with interactive telemetry chart (power, ERG target, HR, RPM, torque, sprint/lap markers), Normalized Power, zone distribution (Z1–Z7), sprint table (peak power, time-to-peak, fatigue index), and FTP trend sparkline.
  - **`.fit` export (`@garmin/fitsdk`)** for Garmin Connect, Strava, and Intervals.icu (`cycling` / `indoorCycling` including automatic interval laps and manual `Z` lap markers).
- **Workout Editor & Import / Export**
  - Visual block editor (structured ERG/Slope blocks, series/interval generator, live profile preview, and preset duplication as templates).
  - Import from **`.zwo`**, **`.mrc`**, **`.erg`**, and **`.json`**, plus export to **`.json`** and **`.zwo`** (e.g. for ROUVY, Zwift, or Intervals.icu).

## Tech Stack

- **Shell / Build:** Electron, `electron-vite`, TypeScript
- **UI:** React 19, Tailwind CSS v4, `lucide-react`, Zustand
- **Database:** SQLite (`better-sqlite3`) + Drizzle ORM
- **Export:** `@garmin/fitsdk`
- **Tests:** Vitest

## Development & Commands

```bash
# Install dependencies
npm install

# Start app in development mode
npm run dev

# Typecheck (main, preload & renderer)
npm run typecheck

# Run unit tests
npm test

# Create production build
npm run build

# Package unsigned macOS installer (.dmg & .app in dist/)
npm run dist:mac

# Package Windows installer (.exe in dist/ — run on Windows or CI)
npm run dist:win
```

## CI & Releases

- **CI (`.github/workflows/ci.yml`):** Runs `lint`, `typecheck`, `test`, and `build` on every push to `main` and every pull request.
- **Release (`.github/workflows/release.yml`):** Verifies the code (and ensures the tag matches `package.json`), builds unsigned **macOS arm64 (`.dmg`)** and **Windows x64 (`.exe`)** installers in parallel, uploads them as workflow artifacts, and publishes a GitHub Release on `v*` tags (`draft: false`). Can also be triggered manually via **Actions → Run workflow**.
  ```bash
  npm version patch
  git push --follow-tags
  ```

> **macOS BLE Note:** Do **not** pair your smart trainer, Zwift Ride, or heart rate monitor in macOS System Settings — all devices connect directly inside the app via Web Bluetooth.
