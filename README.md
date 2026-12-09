# BREA WORLDS 2

**Breaworlds 2** is a 2D sandbox world-building game and account portal by **Bitdawn Studios** (with help from **Mailbox Studios**). Build custom worlds, break and place blocks, plant and splice seeds into new trees, earn Gems, equip wearables, and lock your worlds.

---

## Features

- **Account Portal**: Register, log in, recover an account, or jump straight in as a Guest. Includes a direct **Breaworlds Discord Server** tab (`https://discord.gg/breaworlds`) and soundtrack toggle.
- **Playable 2D Sandbox Engine**: Smooth 60fps Canvas 2D platformer with coyote time, jump buffering, block cracking, particle bursts, and falling snow.
- **Live Online Multiplayer**: Real-time SSE world updates and live player presence across shared worlds, hosted at `https://breaworlds.ai.studio`.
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

### Option 1: Play Online (`breaworlds.ai.studio`)

Breaworlds 2 is an online game powered by `server.ts` (`/api/register`, `/api/login`, `/api/worlds`, and live SSE multiplayer streams), configured to launch at `https://breaworlds.ai.studio`. You can also host on any Node.js cloud host (`npm run build && npm start`).

This repo includes `.github/workflows/pages.yml` for GitHub Actions builds when pushing to `main` (note: static GitHub Pages alone does not run the Node API backend, so online features require the Node server).

### Option 2: Download ZIP or Clone with Git (One-Click Installer)

Anyone who downloads your repository as a **ZIP** (`Code → Download ZIP` on GitHub) or clones it via Git can launch the installer and web portal with one click:

```bash
git clone https://github.com/<your-username>/<your-repo>.git
cd <your-repo>
```

- **Windows**: Double-click `install-and-play.bat` (auto-installs Node.js dependencies, opens `https://breaworlds.ai.studio` in your browser, and starts the local Node.js server on port `3000`).
- **macOS / Linux**: Run `chmod +x install-and-play.sh && ./install-and-play.sh`.

### Manual Terminal Commands

```bash
npm install
npm run dev      # Starts Express + Vite dev server on http://localhost:3000
npm run build    # Builds static dist/ bundle
npm start        # Runs production server
npm run lint     # TypeScript check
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
