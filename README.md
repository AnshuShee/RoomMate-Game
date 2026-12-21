# Room 6 Brawl

A lightweight, cross-device fighting game starring 6 roommates — featuring both the **original 2D HTML5 Canvas version** (repo root) and the main **3D arcade edition** (`room6-brawl-3d/`) built with **Vite + TypeScript + Three.js + GSAP + PeerJS + Web Audio API**.

---

## What We Have Built So Far

### 1. All 6 Custom Rigged 3D Fighters (`room6-brawl-3d/public/models/`)
Every roommate has a rigged `.glb` 3D model (created and refined in Blender) with procedural pose blending, bone-driven attacks, pre-match intro poses, unique fighting stats, and Shakti Super moves:

| Fighter | Outfit & Weapon | Style | Shakti Super | KO Banner |
| :--- | :--- | :--- | :--- | :--- |
| **Souvik Biswas** | Black/grey dhoti, rune tee, chappals, glowing purple skull | Zoner / Mystic Caster | *Kala Jadu Lock* | `CURSED!` |
| **Atul** | Village kurta, gamcha, dhoti, full Indian **bhala (spear)** | Long-Range Bruiser | *Gaon Ka Bhala Storm* | `PIERCED!` |
| **Arjun** | Sleeveless red vest (`03`), red hand wraps, joggers | Close-Range Combo Boxer | *Gali Boxer Barrage* | `KNOCKED OUT!` |
| **Saptak** | Maroon/black/gold cricket jersey (`04`), bat & red ball | Mid-Range Power Hitter | *Helicopter Six Finisher* | `CLEAN BOWLED!` |
| **Anshu** | Royal blue jersey (`#5`), glasses, captain armband, football | Fast Rushdown Striker | *Captain #5 Rocket Shot* | `GOOOAL!` |
| **Rakshit** | Dark tee, striped white shorts, blue towel, slippers, chrome jet spray | Trickster / Debuffer | *2-Hour Flush Tsunami* | `FLUSHED!` |

### 2. Dual 3D Arenas (`Arena3D.ts`)
- **Hell Arena** (`hell_arena.glb` — default, preloaded at boot for fast startup) with animated glowing lava light and floating embers.
- **Geonosis Arena** (`geonosis_arena.glb` — lazy-loaded when selected and cached in memory).
- Arena selector UI synced across **Daylight / Late Night** lighting presets, **Super dimming**, **Low Graphics** mode, and online matches.
- Balanced lighting across all presets to prevent side blowout and keep character colors true to texture.

### 3. Custom Lightweight 3D Fighting Physics (`PhysicsWorld.ts` + `Fighter3D.ts`)
- Zero-WASM custom physics engine built for 60fps on desktop and mobile browsers:
  - Mass-weighted fighter-vs-fighter **pushbox separation** (`minSep = 0.92`) with solid **corner clamping** and low restitution (`0.04`) so fighters feel grounded instead of pinballing.
  - **Active-window melee hitboxes** (`startup` → `startup + active`) so hits register accurately throughout swings/thrusts instead of failing on a single startup frame.
  - **Real world-space weapon/limb contact points** (`getWeaponContactWorldPos()`):
    - **Atul:** Exact world-space **top point tip of `Bhala_Blade`** drives hit detection and impact VFX on Light, Heavy, Special, and Super attacks.
    - **Anshu:** `Foot_R` bone position.
    - **Saptak / Rakshit:** `Hand_R` extended forward for the cricket bat and jet spray nozzle.
    - **Arjun / Souvik:** `Hand_R` bone position.
  - **Combat juice:** Hit-stop (`0.075s` heavy / `0.042s` light), recoil squash-and-stretch on hit, attacker follow-through recoil, grounded hitstun slide friction, wall bounce, ground bounce, pooled directional spark/shockwave particles (`Particles3D.ts`), and frame-rate independent tumbling 3D debris.

### 4. Blender 3D Model & Material Refinement
- Smoothed all 6 character meshes (`bmesh.ops.smooth_vert` + smooth normals + level-1 `SUBSURF` above the `Armature` modifier) while preserving rigging weights.
- Removed noisy `Normal`/`Bump` links before glTF export so faces and skin render cleanly without dark blotches.
- Fixed **Atul's bhala export** by recursively exporting `Atul_Bhala_Top` (parented to `Hand_R`) and all 10 `Bhala_*` child meshes, keeping the lower wooden shaft un-smoothed and crisp.
- Fixed **Atul's `Hand_R` attack pitch angles** across Light, Heavy, and Super moves so the sharp top spearhead tip leads forward into the opponent.
- Fixed **character color accuracy & white side edges** by enforcing `THREE.SRGBColorSpace` on textures, removing the warm albedo multiplier and white Fresnel rim shader, lowering `envMapIntensity` to `0.55`, and adding `?v=3` GLB cache-busting in `AssetLoader.ts`.

### 5. Game Modes, Online Multiplayer, Audio & UI
- **Modes:** `VS BOT`, `LOCAL 2P`, `PRACTICE` (infinite timer & auto-refilling HP), `HOSTEL LADDER`, and `ONLINE (ROOM CODE)` via **PeerJS** WebRTC P2P (`OnlineManager.ts`).
- **Cinematics & UI:** GSAP camera pans and Super timelines, Super freeze state on opponent, minimal arcade HUD (dual-layer health bars, Shakti meters, round timer, combo tags, breaking-news ticker), and responsive mobile touch controls.
- **Startup & Legal Flow:** Boot screen with live asset-loading progress bar, first-visit entertainment/parody disclaimer gate (`localStorage`), and scrollable legal/privacy/audio-credits modal.
- **Audio (`AudioSystem.ts`):** Synthesized Web Audio API SFX + `freesound_community-ready-fight-37973.mp3` fight-start announcement, mute toggle, and settings menu.

---

## Controls (3D Edition)

| Action | Player 1 | Player 2 (Local) |
| :--- | :--- | :--- |
| Move Left / Right | `A` / `D` | `←` / `→` |
| Jump / Crouch | `W` / `S` | `↑` / `↓` |
| Light Attack | `J` (or `F` depending on layout) | Numpad / P2 bindings |
| Heavy Attack | `K` | — |
| Special / Grab | `I` / `F` | — |
| Shakti Super (100%) | `L` / `Space` | — |
| Pause / Mute | `Esc` / `M` | — |

On mobile/touch devices, translucent landscape touch controls (D-pad + action buttons) appear automatically.

---

## Project Structure

```text
RoomMate-Game/
├── index.html, style.css, *.js      # Original 2D Canvas edition (no build step)
├── blender_models/                  # Source .blend files & exported detailed GLBs (local, gitignored)
└── room6-brawl-3d/                  # Main 3D edition (Vite + TypeScript + Three.js)
    ├── public/
    │   ├── audio/                   # Ready-Fight MP3 & optional audio clips
    │   └── models/                  # All 6 fighter GLBs + hell_arena.glb + geonosis_arena.glb
    └── src/game/
        ├── Arena3D.ts               # Dual-arena loader & balanced lighting presets
        ├── AssetLoader.ts           # GLB preloader, caching (?v=3), portrait/cutout helpers
        ├── AudioSystem.ts           # Web Audio API SFX + fight-start MP3 playback
        ├── Fighter3D.ts             # Fighter state machine, bones, animations & hitboxes
        ├── Game.ts                  # Main loop, modes, camera cinematics & HUD updates
        ├── InputManager.ts          # Keyboard & multi-touch input handling
        ├── OnlineManager.ts         # PeerJS WebRTC room-code multiplayer
        ├── Particles3D.ts           # Pooled sparks, streaks, shockwaves & impact flashes
        ├── PhysicsWorld.ts          # Custom pushbox, corner clamping & debris physics
        ├── AIController.ts          # CPU opponent AI
        ├── Roster.ts / fighters.ts  # Per-fighter config, stats & movesets
        └── PortraitGen.ts           # Dynamic portrait rendering
```

---

## How to Run Locally

### 3D Edition (`room6-brawl-3d`)
```bash
cd room6-brawl-3d
npm install
npm run dev
```
Then open `http://localhost:5173`.

To create a production build:
```bash
npm run build
```

### Original 2D Canvas Edition
Open `index.html` at the repository root directly in a browser (no build step required).

---

## Development History (Git Log)
- `0ff5d41` — Add Geonosis Arena 3D stage with arena selector UI, desert lighting, and online sync
- `9c1df7d` — Complete 6/6 rigged 3D fighters (add Rakshit), custom physics/supers, boot screen, disclaimer & legal modal
- `64db045` — Add Anshu & Saptak 3D rigged models, Web Audio SFX, and lighting/skin smoothing
- `8a01a18` — Add rigged 3D Souvik, Atul & Arjun models, custom physics, 180 HP & combat optimizations
- `118f683` — Add hybrid per-fighter animations, reference hostel arena, GSAP cinematics, minimal HUD, Practice mode, and PeerJS online 1v1
- `4f307c5` — Initial commit: Room 6 Brawl 2D & 2.5D Real Edition (Three.js + GSAP)

### Latest Local Changes (Not Yet Pushed)
- Added `hell_arena.glb` as the default arena alongside selectable `geonosis_arena.glb`.
- Added `freesound_community-ready-fight-37973.mp3` fight-start audio in `AudioSystem.ts`.
- Smoothed all 6 fighter GLBs in Blender, removed blotchy bump/normal baking, restored Atul's full bhala hierarchy, and oriented Atul's bhala attacks so the top spearhead tip leads forward.
- Implemented world-space `Bhala_Blade` tip hit detection, per-fighter bone/weapon contact VFX, active-window attack hitboxes, hit-recoil squash-and-stretch, corner clamping, and balanced arena lighting without white side glow.
