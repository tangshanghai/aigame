# Merge Planet

A lightweight **drop + merge physics** H5 game with an arcade-cosmic look: aim, release, and drop planets; two planets of the same tier merge into the next one when they collide. Chain merges for combo multipliers, keep planets below the overload line, and collide two Galaxies to trigger a supernova.

The project is entirely static (HTML + CSS + JavaScript). There is **no build step, no Node server, and no external network dependency**—upload the folder to any static host and it runs.

---

## 1. What's Included

```text
merge-planet/
├─ index.html                 # Entry point and all UI markup
├─ README.md                  # This document
├─ assets/
│  ├─ favicon.svg             # Site icon
│  └─ fonts/
│     ├─ lilita-one-400.woff2 # Display font (local)
│     ├─ OFL-LilitaOne.txt    # Font license
│     ├─ rubik-variable.woff2 # Body font, variable weight (local)
│     └─ OFL-Rubik.txt        # Font license
├─ css/
│  └─ style.css               # Arcade HUD, responsive UI, overlays, animations
├─ js/
│  ├─ huhu.js                 # Original huhu.js (unchanged ad SDK entry point)
│  ├─ config.js               # Physics, gameplay and ad frequency settings
│  ├─ planets.js              # Procedural artwork for all 11 planets
│  ├─ audio.js                # Web Audio SFX, synthesized live (no audio files)
│  ├─ ads.js                  # Ad adapter around the huhu.js globals
│  ├─ game.js                 # Physics, merging, combos, overload, rendering, FX
│  └─ app.js                  # Start/pause/results/star map/ads/background
└─ vendor/
   ├─ matter.min.js           # Matter.js 0.20.0 (local physics engine)
   └─ MATTER-LICENSE.txt      # Matter.js MIT license
```

Scripts are loaded in this order with `defer`:

```html
<script src="vendor/matter.min.js" defer></script>
<script src="js/huhu.js" defer></script>
<script src="js/config.js" defer></script>
<script src="js/planets.js" defer></script>
<script src="js/audio.js" defer></script>
<script src="js/ads.js" defer></script>
<script src="js/game.js" defer></script>
<script src="js/app.js" defer></script>
```

---

## 2. Deploying

1. Upload **everything inside** `merge-planet/` to your server, keeping the folder structure (the site root or a subdirectory both work; every asset uses a relative path).
2. Make sure `index.html` is reachable directly:
   - Root deploy: `https://your-domain.com/`
   - Subdirectory deploy: `https://your-domain.com/game/`
3. No routing rewrites, Node, database, or build tooling are required.
4. HTTPS is recommended in production. Serve `index.html` with no caching (or a short cache) and cache the versioned JS/CSS/vendor files longer if desired.

Quick local preview:

```bash
cd merge-planet
python -m http.server 8080
# open http://127.0.0.1:8080/
```

You can also open `index.html` directly from disk; all assets are local and relative.

### Optional Nginx example

```nginx
server {
    listen 80;
    server_name your-domain.com;
    root /var/www/merge-planet;
    index index.html;

    location = /index.html {
        add_header Cache-Control "no-cache";
    }

    location / {
        try_files $uri $uri/ =404;
    }
}
```

---

## 3. Gameplay

- **Evolution path (11 tiers)**:
  `Stardust → Meteor → Moon → Mercury → Mars → Earth → Neptune → Saturn → Jupiter → Sun → Galaxy`
- **Droppable starting planets**: Stardust, Meteor, Moon, Mercury and Mars (weights 20 / 24 / 24 / 20 / 12).
- **Merging**: two planets of the same tier merge on contact into the next tier. The new planet spawns at the mass-weighted midpoint. Two Galaxies annihilate and trigger a supernova for a large bonus.
- **Combos**: merges within 2.4 seconds chain together (up to ×9). The score multiplier is `1 + (combo − 1) × 0.25`, capped at ×3.
- **Overload**: if a planet's top stays above the dashed overload line and it is nearly still for more than 2 seconds, the run ends.
- **Revive**: once per run. Top planets (anything with its top above `dangerY + 48`) are cleared, then play resumes with 0.9 seconds of overload protection.
- **Base merge scores**: Meteor 2, Moon 5, Mercury 10, Mars 20, Earth 35, Neptune 55, Saturn 85, Jupiter 130, Sun 200, Galaxy 300, Supernova 1200. The combo multiplier applies on top.
- **Star Map**: discovering a new tier unlocks it and shows a toast. On tall screens it shows planet names under each icon; on short screens it compacts to icons only, and the Help dialog always lists the full evolution path. The first Galaxy pauses the game for a discovery celebration; after that, two Galaxies can be collided for the supernova.

### Controls

| Device | Input |
| --- | --- |
| Touch | Press and drag left/right inside the chamber, release to drop |
| Mouse | Press and drag left/right inside the chamber, release to drop |
| Keyboard | `←` / `→` or `A` / `D` to fine-tune the drop position (`Shift` moves faster), `Space` / `Enter` to drop, `P` to pause, `Esc` to pause or close dialogs |

The sound toggle and pause button are at the top right during play. The start screen also has a sound toggle in the top-right corner.

---

## 4. Ads (huhu.js)

### 4.1 What is already integrated

`index.html` includes `js/huhu.js`. The `AdManager` in `js/ads.js` maps game actions to the globals exposed by huhu.js:

```js
// Rewarded video
window.huhu_showRewardedVideoAd(successCallback, failCallback);

// Interstitial
window.huhu_showInterstitialAd(successCallback, failCallback);
```

`js/huhu.js` is provided unchanged.

### 4.2 The two ad placements

#### Rewarded video: revive

- **Where**: the primary button on the result dialog, `Watch Video to Revive`.
- **Rules**: at most once per run. When the native bridge is present, tapping it calls `huhu_showRewardedVideoAd`; the run resumes in the huhu success callback. If the ad fails or the player exits early, the result dialog stays open and an inline toast appears; the player can retry.
- **What revive does**: clears the top danger planets, grants 0.9 seconds of overload protection, and keeps the score and Star Map progress. The combo counter resets.
- **Plain browser without an `android` bridge**: the button becomes `Free Revive`; no ad call is made and the revive is granted directly, so the web preview stays fully playable.

#### Interstitial: before the next run

- **Where**: when tapping `Play Again`, or when starting again from the home screen after at least one completed run.
- **Rules**: by default, one opportunity every 2 completed runs; at least 45 seconds between interstitials; the most recently completed run must be at least 12 seconds long; the same completed-run count never triggers twice. Each opportunity shows one ad.
- **Recommended placement**: after the result screen, before the next run starts, so it never interrupts active play.
- **Failure handling**: if the interstitial fails or times out, the next run starts silently.
- **Plain browser**: no bridge, so interstitials are skipped.

“Completed run” means the player left a result dialog via `Play Again` or `Main Menu`. Restarting from the pause menu does not count as a completed run.

### 4.3 Native WebView bridge contract

Based on the provided `huhu.js`, the native Android side must implement these bridge methods (names follow what huhu.js actually calls):

| Direction | Method / callback |
| --- | --- |
| H5 → native | `android.showRewardVideo(params)` (rewarded video) |
| H5 → native | `android.showInterstitial(params)` (interstitial) |
| native → H5 | `onRewardVideoShow()`, `onReward()`, `onAdClose()`, `onAdFail()` (rewarded) |
| native → H5 | `onInterstitialShow()`, `onAdClose()`, `onAdFail()` (interstitial) |

Notes:

- The provided `huhu.js` calls `android.showRewardVideo`, **not** `showRewardVideoAd`; keep the native bridge method name consistent with it.
- The final rewarded success callback is triggered by `huhu.js` inside `onAdClose` from its internal status; keep the native callback order consistent with your SDK docs.
- `HUHU_gameLoadingCompleted()` is called once by `app.js` after initialization. In the provided huhu.js this is an empty function intended for native-side extension.
- On ad failure, call `onAdFail()`. If the native method throws and never calls back, `ads.js` falls back after `config.ad.timeoutMs`; normal native callbacks are strongly recommended for a responsive experience.

### 4.4 Ad settings

Edit the `ad` block in `js/config.js`:

| Option | Default | Description |
| --- | --- | --- |
| `enabled` | `true` | Master ad switch. Setting it to `false` behaves like a bridge-less environment (free revive, no interstitials) |
| `rewardedRevive` | `true` | Show/allow the rewarded-video revive |
| `interstitialEveryRuns` | `2` | One interstitial opportunity per N completed runs; set to `0` to disable the frequency logic |
| `interstitialMinIntervalMs` | `45000` | Minimum time between interstitials |
| `interstitialMinRunSeconds` | `12` | Minimum duration for a completed run to count toward the frequency rule |
| `timeoutMs` | `60000` | Fallback wait if the SDK never calls back (includes rewarded playback time) |

### 4.5 Local ad callback test

You can inject a temporary bridge in a plain browser to exercise the flow (local testing only):

```js
window.android = {
  showRewardVideo() {
    setTimeout(() => {
      onRewardVideoShow();
      onReward();
      onAdClose();
    }, 600);
  },
  showInterstitial() {
    setTimeout(() => {
      onInterstitialShow();
      onAdClose();
    }, 600);
  }
};
```

Then finish a run and try the revive button, or trigger a second `Play Again`. Refreshing the page removes the stub.

---

## 5. Tuning

Key parameters live in `js/config.js`:

- `world`: logical canvas 480 × 720, chamber bounds, bottom corner radius, drop height, overload line.
- `physics`: fixed 60 Hz step, gravity, friction, restitution, iteration counts.
- `gameplay`: spawn cooldown, overload time, combo window and multiplier, revive clear margin, droppable tiers/weights, per-tier base scores, supernova score.
- `ad`: see the table above.

To change planet order, names, colors or artwork, update `RADII` / `INFO` and the matching `draw*` functions at the top of `js/planets.js`. `RADII.length` determines the total number of tiers; game logic adapts, but balance and the Star Map layout should be rechecked.

Progress is saved in `localStorage` using the `mergePlanet.v1.` prefix:

- `mergePlanet.v1.best` — all-time best score
- `mergePlanet.v1.muted` — sound toggle
- `mergePlanet.v1.discovered` — array of discovered planet tiers

Clear site data to reset progress.

---

## 6. Debugging and Testing

- Append `?debug=1` to the URL to expose `window.MergePlanetApp` (includes `game`, `ads`, `profile`, `hooks`). It does not affect normal visitors.
- Ad debugging: in the WebView, confirm `window.android.showRewardVideo` and `window.android.showInterstitial` exist; use the revive button on the result screen or trigger a second `Play Again`.
- Areas covered during development testing (headless Chrome + local static server):
  - pointer/touch drag-to-drop, keyboard dropping and fine positioning;
  - same-tier merging, combo multipliers, overload detection, natural and simulated game-over;
  - Star Map unlocks and persistence, sound toggle persistence;
  - first-Galaxy discovery dialog, two-Galaxy supernova;
  - pause, resume, help, Main Menu, automatic pause when the page is hidden;
  - mocked Android bridge testing for rewarded success/failure/timeout, interstitial success/failure, frequency control and browser fallback;
  - layout checks at 320 / 360 / 375 / 390 / 430 px widths and 1366 / 1440 px desktop widths, plus the mobile landscape rotate hint.

---

## 7. Third-party and Legal

- Physics engine: [Matter.js](https://github.com/liabru/matter-js) v0.20.0, MIT License. See `vendor/MATTER-LICENSE.txt`.
- Planets, background, buttons, dialogs and all other visuals are generated procedurally with Canvas 2D and CSS. The project has no external image, audio or CDN dependencies; the only font files are bundled locally in `assets/fonts/`.
- Fonts: **Lilita One** by Juan Montoreano and **Rubik** by The Rubik Project Authors, both under the SIL Open Font License 1.1. License texts are included next to the font files.
- Sound effects are synthesized at runtime with the Web Audio API—no audio files.
- `js/huhu.js` is the ad bridge script supplied with the requirement and is kept untouched. If your platform provides a newer build, replace that file (keeping the same global function signatures) or adapt `js/ads.js`.
