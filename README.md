# Radball Indoor Trainer

Desktop-Anwendung für hochspezifisches Indoor-Training im **Radball** (Spielzeit: 2 × 7 Minuten) — entwickelt für **Elite Rivo (FTMS)**, **Zwift Ride** und optionale BLE-Herzfrequenzgurte unter macOS.

## Features

- **BLE-Hardware-Layer & Auto-Connect**
  - **Smart-Trainer (FTMS `0x1826`):** Live-Leistung (W), Trittfrequenz (RPM), Geschwindigkeit, berechnetes Drehmoment (Nm), serialisierte Control-Point-Queue mit Command-Coalescing (`ERG`, `Slope`/`Simulation`, `Resistance`).
  - **Zwift Ride (`0xFC82`):** `RideOn`-Handshake, 16-Tasten-Bitmaske, analoge Brems-/Lenkhebel (Hysterese), Master-/Slave-Erkennung inkl. 1-Klick-Wechsel.
  - **Herzfrequenz (`0x180D`):** Direkte Kopplung mit automatischem Fallback auf FTMS-HR-Bridging.
  - **Konfigurierbares Mapping & Virtuelles Schalten:** Kontextabhängige Belegung (*Während der Fahrt* / *Im Menü*) inkl. Learn-Modus, frei editierbarem Gangprofil und Sprint-Makro.
- **Workout-Engine & Presets**
  - Driftfreier 1-Hz-Loop (`performance.now()`), automatischer **ERG ↔ Slope Pre-Switch** vor Sprints, Audio-Cues (Web Audio API & optional `speechSynthesis`), kontrastreiches Vollbild-HUD.
  - Integrierte Presets: **Antrittstraining (Drehmoment)**, **Radball-Match-Simulator (Fix & Reaktiv)**, **Turnier-Simulation**, **Zone 2**, **Sweetspot**, **Over-Under** sowie **FTP-Tests (20 min & Ramp)** mit automatischer Zonenberechnung.
- **Historie, Metriken & `.fit`-Export**
  - Lokale Speicherung in SQLite (`better-sqlite3` + Drizzle ORM, WAL-Modus) im 1-Hz-Raster.
  - **Power-Duration-Curve (PDC)** mit Radball-Fokus (**5 s – 7 min**), Zeitraum-Filter (`30 Tage` / `90 Tage` / `Gesamt`), **Watt / W/kg**-Umschaltung und Session-Vergleich.
  - Session-Detailansicht mit interaktivem Telemetrie-Chart (Leistung, ERG-Ziel, HF, RPM, Drehmoment, Sprint-/Lap-Marker), Normalized Power, Zonenverteilung (Z1–Z7), Sprint-Tabelle (Peak, Time-to-Peak, Fatigue Index) und FTP-Trend.
  - **`.fit`-Export (`@garmin/fitsdk`)** für Garmin Connect, Strava & Intervals.icu (`cycling` / `indoorCycling` inkl. automatischer Intervall- und manueller `Z`-Laps).
- **Workout-Editor & Import / Export**
  - Visueller Block-Editor (strukturelle ERG-/Slope-Blöcke, Serien-/Intervall-Generator, Live-Profil-Vorschau, Presets als Vorlage kopierbar).
  - Import von **`.zwo`**, **`.mrc`**, **`.erg`** und **`.json`** sowie Export als **`.json`** und **`.zwo`** (z. B. für ROUVY, Zwift oder Intervals.icu).

## Tech-Stack

- **Shell / Build:** Electron, `electron-vite`, TypeScript
- **UI:** React 19, Tailwind CSS v4, `lucide-react`, Zustand
- **Datenbank:** SQLite (`better-sqlite3`) + Drizzle ORM
- **Export:** `@garmin/fitsdk`
- **Tests:** Vitest

## Entwicklung & Befehle

```bash
# Abhängigkeiten installieren (inkl. Rebuild von better-sqlite3 für Electron)
npm install

# App im Entwicklungsmodus starten
npm run dev

# Typecheck (Main, Preload & Renderer)
npm run typecheck

# Unit-Tests ausführen
npm test

# Produktions-Build erstellen
npm run build
```

> **Hinweis zu BLE unter macOS:** Smart-Trainer, Zwift Ride und HR-Gurt bitte **nicht** in den macOS-Systemeinstellungen koppeln — die Verbindung erfolgt direkt über die App via Web Bluetooth.
