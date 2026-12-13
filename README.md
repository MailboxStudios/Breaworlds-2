# BREA WORLDS 2 (Second Edition)

**Breaworlds 2** is the **Second Edition** of Breaworlds — a 2D sandbox world-building game and account portal by **Bitdawn Studios** (with help from **Mailbox Studios**). Build custom worlds, break and place blocks, plant and splice seeds into new trees, earn Gems, equip wearables, trade with World & Titanium Locks, and lock your worlds.

---

## Features

- **Account Portal**: Register, log in, recover an account, or jump straight in as a Guest. Includes a direct **Breaworlds Discord Server** tab (`https://discord.gg/breaworlds`) and soundtrack toggle.
- **Playable 2D Sandbox Engine**: Smooth 60fps Canvas 2D platformer with coyote time, jump buffering, block cracking, particle bursts, and falling snow.
- **Live Online Multiplayer**: Real-time SSE world updates and live player presence across shared worlds, hosted at `https://ais-pre-5ii74it4uyumlwco4ilz67-1032899516452.europe-west2.run.app`.
- **Worlds & Portal Travel**: Explore built-in worlds (`WINTER`, `START`, `FARM`, `TRADE`, `PARKOUR`) or type any custom world name to generate and save a brand-new world.
- **Seed Splicing & Tree Farming**: Plant seeds on open ground, splice compatible seeds together to discover new recipes, and harvest ripe trees for blocks, bonus seeds, and Gems.
- **Locks & World Protection**: Claim a 9x9 zone with a **Small Lock** or lock an entire world under your name with a **World Lock**.
- **Bitdawn Shop & Wearables**: Spend earned Gems on locks, seed packs, the **Winter Crown**, **Frost Wings** (grants Double Jump & mid-air glide), and the **Golden Pickaxe** (2x mining speed).
- **Audio & Soundtrack**: Toggle the *Breaworlds Mini Game Theme* (by **Feat**) alongside synthesized Web Audio sound effects.

---

## Controls

| Input | Action |
| :--- | :--- |
| `W` / `A` / `S` / `D` or Arrow Keys | Move & Jump |
| `Space` | Jump (Double Jump / Glide with Frost Wings) |
| `Left Click` | Use selected tool, break block, plant/splice seed, or place block |
| `Right Click` or `F` | Punch / break / harvest directly |
| `1` – `9` / `0` | Switch hotbar slots |
| `B` | Open Bitdawn Shop |
| `R` | Open Seed Splicing Guide |
| `Esc` | Pause / Resume |

---

## Splicing Recipes

Plant a base seed on open ground above a solid block, then plant the second seed directly on top of it:

- **Dirt Seed + Rock Seed** = Timber Seed
- **Snow Seed + Rock Seed** = Ice Seed
- **Dirt Seed + Timber Seed** = Brick Seed
- **Ice Seed + Snow Seed** = Glass Seed
- **Brick Seed + Timber Seed** = Gold Seed
- **Gold Seed + Ice Seed** = Gem Tree Seed

---

## Getting Started (GitHub Pages, Git & ZIP Installer)

### Option 1: Play Online

Breaworlds 2 is an online game powered by `server.ts` (`/api/register`, `/api/login`, `/api/worlds`, and live SSE multiplayer streams). Publish directly from AI Studio or host on any Node.js cloud host (`npm run build && npm start`).

This repo includes `.github/workflows/pages.yml` which builds and deploys the full playable Breaworlds 2 web game directly to GitHub Pages (connected to the live multiplayer server, with automatic offline sandbox fallback) on every push to `main`.

### Option 2: Download ZIP, Clone with Git, or Download `Breaworlds 2.exe`

Anyone who downloads your repository as a **ZIP** (`Code → Download ZIP` on GitHub) or clones it via Git can generate and play the standalone **Breaworlds 2.exe** desktop launcher with one click (and GitHub Actions also builds `Breaworlds-2-Windows-Exe` automatically):

```bash
git clone https://github.com/<your-username>/<your-repo>.git
cd <your-repo>
```

- **Windows**: Double-click `install-and-play.bat` — launches `Breaworlds 2.exe` in ~2 seconds and installs packages automatically, or download `Breaworlds 2.exe` directly from the title portal.
- **Android (`.apk`)**: Official Android Studio / Gradle project lives in `android/` (with built-in mobile touch D-pad, Jump, Punch, and tap-to-build controls). Push to GitHub to auto-build and sign `Breaworlds 2.apk` via `.github/workflows/build-apk.yml`, or run `android/build-apk.bat` locally.
- **macOS / Linux**: Run `chmod +x install-and-play.sh && ./install-and-play.sh`.

### Manual Terminal Commands

```bash
npm install
npm run dev       # Starts Express + Vite server
npm run build     # Builds static dist/ bundle
npm run build:exe # Builds Breaworlds 2.exe (Windows)
npm run build:apk # Builds Breaworlds 2.apk (Android SDK/Gradle)
npm start         # Runs production server
npm run lint      # TypeScript check
```

---

## Project Structure

```text
├── index.html
├── metadata.json
├── package.json
├── server.ts                  # Express backend & Vite dev middleware (/api/register, /api/login, /api/worlds)
├── src/
│   ├── App.tsx                # Game shell, HUD, hotbar, and save sync
│   ├── index.css              # Tailwind CSS & Breaworlds 2 panel theme
│   ├── components/
│   │   ├── BreaworldsLogo.tsx # Custom SVG BREA WORLDS 2 wordmark
│   │   ├── GameCanvas.tsx     # 60fps 2D sandbox simulation & renderer
│   │   ├── GameModals.tsx     # World Portal, Shop, Splice Guide, and Pause modals
│   │   └── TitlePortal.tsx    # Account portal & Discord community screen
│   └── game/
│       ├── audio.ts           # Feat soundtrack player & Web Audio SFX
│       ├── items.ts           # Blocks, seeds, wearables, shop & splice recipes
│       └── types.ts           # Shared TypeScript interfaces
```

---

## Credits

- **Bitdawn Studios** — All rights reserved
- **Mailbox Studios** — Helped with development
- **Feat** — Soundtrack (*Breaworlds Mini Game Theme*)
- Community Discord: [https://discord.gg/breaworlds](https://discord.gg/breaworlds)
