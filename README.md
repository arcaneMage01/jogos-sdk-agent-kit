[**English**](README.md) | [简体中文](README.zh-CN.md)

# Jogos SDK Agent Kit

An integration kit for the Jogos platform SDK, built for **AI agents and developers**: an executable
integration contract, runnable examples, a pitfall checklist and self-check scripts.

The official docs are written for humans and spread across 10+ pages; this repo compresses them into a
structure **an agent can execute directly**:

- `.agents/skills/` — per-engine skills; an agent reads one file and can finish the integration
- `examples/` — four runnable projects (H5 / Cocos / three.js / Unity); copy and adapt
- `shared/jogos-boot.js` + `shared/jogos-bridge.js` — page-first SDK boot (download in `<head>`, `init` + `loadingStart` on `DOMContentLoaded`) and engine-agnostic layer wrapping lifecycle/ads/save/banner pitfalls
- `tools/` — local static server plus an integration self-check script

> Official docs: <https://docs.jogos.com/guide/sdk/introduction.html>
> Coverage: **H5 / Cocos / three.js / Unity WebGL**; all four examples are the same playable coin game.

> **SDK integration is mandatory for every game listed on the platform — serving ads is optional.**
> Every game must load the SDK and complete the required lifecycle (`init` → `loadingStart` →
> `loadingEnd`), even a free game that will never show ads. The one decision that **must** come from the
> user (never guessed) is whether the game serves ads: ask before changing code and before
> `save_game_settings`. `isAdService` is linked to that initial ads confirmation — ads confirmed: it **must**
> be enabled (`true`); ads declined: it does **not** need to be enabled.
>
> **Already-published game (updates only):** if the user is only integrating or updating an existing
> published game, skip the ads question and do not change any existing settings (`save_game_settings`,
> `isAdService`, ...) unless the user explicitly asks; keep the current settings and ad behavior.
> **Update exception — newly added ad integration:** if the updated build adds ad integration while
> the game's existing listing configuration has ad service disabled, explicitly ask the user whether
> to enable ad service — ask only, never decide on your own; leaving it off causes review rejection.

---

## Repository layout

```
.
├── .agents/skills/
│   ├── jogos-sdk-core/            # Shared integration contract (read this first)
│   ├── jogos-h5-integration/      # Vanilla H5 / Canvas / Phaser / Construct
│   ├── jogos-cocos-integration/   # Cocos Creator 2.x / 3.x
│   ├── jogos-threejs-integration/ # three.js / PlayCanvas and other WebGL engines
│   ├── jogos-publish/             # Store publishing through the Jogos MCP server
│   ├── jogos-online-qa/           # Manual online QA (QATool) gate: hand-off card + steps
│   └── jogos-cover-art/           # Store cover / key visual generation (1920x1080 + 800x800)
├── shared/
│   ├── jogos-boot.js              # Page-first SDK boot (download in head, init+loadingStart on DOMContentLoaded)
│   ├── jogos-bridge.js            # Engine-agnostic layer (reuses jogos-boot; shared by H5/three.js examples)
│   └── page-shell.js              # Browser default-behavior fixes (scroll/context menu/selection)
├── examples/
│   ├── h5-canvas/                 # Vanilla Canvas playable example (Coin Rush)
│   ├── threejs-demo/              # three.js playable example (Coin Orbit)
│   ├── cocos-demo/                # Full Cocos Creator 3.8.7 project (runtime-built UI)
│   └── unity-demo/                # Unity SDK source project + playable IAA demo (Loading/Game)
├── docs/
│   ├── main-flow.md               # Main flow: ads / banner / ranking / cloud save / IAP dedupe
│   ├── quickstart.md              # 30-minute integration path
│   ├── pitfalls.md                # 33 real pitfalls (symptom / cause / fix)
│   ├── requirements.md            # Platform requirements + ad rules + bundle limits
│   ├── acceptance.md              # Pre-submission acceptance checklist
│   ├── publish-mcp.md             # Store publishing through the Jogos MCP server
│   ├── online-qa.md               # First-submission online QA manual (QATool) + agent hand-off card — English + 中文
│   ├── webgl-optimizer.md         # Unity WebGL Optimizer guide (ASTC 8x8 / global settings / audio) — English + 中文
│   └── ChangeLogs/                # Dated change log, one file per day (YYYY-MM-DD.md)
└── tools/
    ├── serve.py                   # Local static server (no-store, Content-Encoding for .br/.gz WebGL builds)
    ├── compress_covers.py         # Cover compression for upload (JPG/JPEG or PNG, <= 2 MB, TinyPNG-style)
    ├── verify_integration.py      # Static scan of build output (Unity: project source too) for integration points
    ├── jogos_observer.js          # Injected runtime observer (init / storage / pause hooks)
    ├── jogos_test.py              # Playwright runtime test for the three gate checks
    ├── build_unity_jslib.py       # Rebuild Unity jslib into the Emscripten-safe __postset layout
    └── test_unity_jslib.js        # Simulated Emscripten linking check for the Unity jslib
```

---

## Run it in 5 minutes

```bash
# 1. Start the local server (HTTP is required; SDK behavior differs under file://)
python tools/serve.py            # http://127.0.0.1:8080

# 2. Open an example
#    H5        http://127.0.0.1:8080/examples/h5-canvas/
#    three.js  http://127.0.0.1:8080/examples/threejs-demo/
#    Cocos     open examples/cocos-demo/ with Cocos Creator 3.8.7
#    Unity     open examples/unity-demo/ with Unity 2021.3 and press Play

# 3. Offline / no CDN: force mock mode (ads, save and banner are simulated locally)
http://127.0.0.1:8080/examples/h5-canvas/?mock=1
```

On `localhost` the official SDK already simulates ads. `?mock=1` is only a fallback when the SDK script
cannot load at all, and **must never be used as acceptance evidence**.

---

## Integration contract (identical for every engine)

The lifecycle is mandatory for every game: `init` → `loadingStart` → first bundle/scene loaded →
`loadingEnd`.

```js
// 1. index.html <head>: start the SDK download immediately and run init + loadingStart on
//    DOMContentLoaded, in parallel with the engine/game assets (NEVER download/init from game code
//    after the engine has booted — that makes the funnel serial).
// <script src="shared/jogos-boot.js"></script>

// 2. Game code: load assets in parallel, then await the page-side boot promise
await loadAssets();
const systemInfo = await window.JOGOS_SDK_BOOT_PROMISE; // init + loadingStart already succeeded

// 3. Required: report the game is playable once the first bundle + first scene are ready
await window.JOGOS_SDK.game.loadingEnd();

// 4. Pause/resume (level end, menu open, focus loss)
await window.JOGOS_SDK.game.pause();
await window.JOGOS_SDK.game.continuePlay();
```

Without the boot script, load the SDK from `index.html` and call `init()` + `loadingStart()` inside
`document.addEventListener('DOMContentLoaded', ...)`. Unity uses its own `jogos-boot.js`; Cocos uses
the same page boot through `build-templates/web-mobile/` (reference in `examples/cocos-demo/`).

Four hard rules:

1. **Boot page-first**: start the SDK download in `index.html` `<head>` and call `init()` +
   `loadingStart()` on `DOMContentLoaded`, in parallel with engine/assets. Calling anything before
   `init` throws `460`, and `init` may only run once (cache/reuse the page promise).
2. **`loadingStart` and `loadingEnd` are mandatory**: `loadingStart` right after `init`, `loadingEnd`
   once the first bundle + first scene are loaded. `loadingEnd` must mean "truly playable" — never
   first-frame rendering.
3. **Rewarded ads grant only on `onfinished`**, never on `onerror`; do not rely on
   `onstarted → onfinished` ordering (a direct `finished` path exists).
4. **Ad serving is optional but must be explicitly confirmed by the user (never guessed).** That
   initial ads confirmation drives `isAdService`: ads confirmed ⇒ it must be enabled (`true`); ads
   declined ⇒ it does not need to be enabled. Not serving ads does not remove SDK integration or the
   lifecycle. For an already-published game being updated only, skip this confirmation and keep the
   existing settings/ad behavior unless the user explicitly asks — **except** when the update newly
   adds ad integration while ad service is disabled: explicitly ask the user whether to enable ad
   service (ask only, never decide).

---

## Main flow (start here)

95% of integrators only need these four things. Full details, code and pitfalls: [docs/main-flow.md](docs/main-flow.md).

| Capability | Key points |
|---|---|
| Rewarded / interstitial | Grant only on `onfinished`; interstitial only on level end/death; pause + mute + block input during ads |
| Banner | **Unity uses the `JogosBanner` prefab/component; Cocos uses `JogosBannerUI` + `BannerUI.prefab`**; only engines outside those two use the H5 `banner.requestBanner`, and they must re-sync position on resize |
| Ranking | Leaderboard name/data type must match the console; the second argument is `{ dataType: value }`, e.g. `{ "number": 1200 }` |
| Cloud save | Unity uses IndexedDB and **keeps the key `PlayerPrefs`** (other keys need console config); localStorage may only be read/written after `init` succeeds |
| IAP | Write a local pre-order first, reconcile on startup plus polling fallback, and call `deliverGoods` only after the game grants the item (see `PreOrderMgr.ts`) |

Why banner cannot use the H5 approach: **a web-layer ad does not follow the engine canvas**, so when the
viewport changes the page and in-game layout drift apart. The engine component must push the new
position/size to the page; the Unity/Cocos wrappers already do this.

---

## Using the skills (for agents)

**Option A: let the agent read this repo directly**

Point the agent at the repo path, for example:

```
Before integrating the Jogos SDK, read jogos-sdk-agent-kit/.agents/skills/jogos-sdk-core/SKILL.md,
then follow .agents/skills/jogos-cocos-integration/SKILL.md.
Run tools/verify_integration.py when done.
```

**Option B: copy the skills into your game repo (recommended long-term)**

```bash
# Neutral cross-tool directory recognized by Claude Code / Cursor / Trae / Codex
cp -r .agents/skills/jogos-sdk-core .agents/skills/jogos-h5-integration <your-game>/.agents/skills/
```

> Note: keep skills in `.agents/skills/` (or `.agent/skills/`), **not only in `.trae/` / `.cursor/`**,
> otherwise another toolchain will not find them.

**Option C: one-line task template**

```
First ask whether this game serves ads — never guess (SDK integration itself is mandatory). Skip the
question for an already-published game that is only being integrated/updated, and keep existing
settings unless the user explicitly asks. Exception: if an update adds ad integration while ad service
is disabled, ask the user whether to enable ad service — ask only, never decide.
Then integrate the Jogos SDK into the current game following .agents/skills/jogos-sdk-core/SKILL.md:
- page-first boot: jogos-boot.js in index.html <head>, init + loadingStart on DOMContentLoaded in parallel with assets
- loadingEnd once playable (all lifecycle calls mandatory)
- pause/continuePlay on blur/focus; pause and mute during ads
- grant rewarded ads only on onfinished; interstitial only on level end
- save with a stable localStorage key; do not call synchronizeToCloud frequently
- run python tools/verify_integration.py <build-dir> when done
```

For store cover art, read
[.agents/skills/jogos-cover-art/SKILL.md](.agents/skills/jogos-cover-art/SKILL.md) — landscape
1920×1080 and square 800×800 are required; portrait 1080×1920 is optional. **JPG/JPEG** is recommended
for covers; compress outputs with
`python tools/compress_covers.py <files-or-dir> -o <out-dir>` (Pillow; optional
`pip install imagequant` for TinyPNG-grade PNG compression).

---

## Engine support matrix

| Engine | Status | Integration | Example |
|---|---|---|---|
| Vanilla H5 / Canvas / Phaser / Construct | ✅ | Page-first `shared/jogos-boot.js` + HTML5 SDK + `shared/jogos-bridge.js` | `examples/h5-canvas` |
| three.js / PlayCanvas / Babylon | ✅ | Same as H5 (page-first `jogos-boot.js`) | `examples/threejs-demo` |
| Cocos Creator 3.x | ✅ | Page-first `jogos-boot.js` build template + platform TypeScript wrapper + `JogosBridge.ts` | `examples/cocos-demo` |
| Cocos Creator 2.x | ✅ | Same HTML5 SDK (identical API) with page-first `jogos-boot.js` | See `jogos-cocos-integration` |
| Unity WebGL | ✅ | `JogosSDK` source project (v1.4.1) + page-first `jogos-boot.js` (download in `<head>`, `init` + `loadingStart` on `DOMContentLoaded`) + playable IAA demo (`webGLTemplate: PROJECT:Jogos`) | `examples/unity-demo` |

---

## End-to-end flow (ads confirm → integration → review)

One picture for the whole path: **ask the user whether the game serves ads first** (never guess), then
integrate the mandatory SDK lifecycle, clear the two gates, prepare the assets, and create/submit the
game over MCP. Every diamond is a real branch where the flow can stop. For an already-published game
that is only being integrated or updated, skip the ads question and keep its existing settings
(`isAdService`, `save_game_settings`, ...) unless the user explicitly asks. **Exception:** if an
update adds ad integration while ad service is disabled, ask the user whether to enable ad service
(ask only, never decide).

```mermaid
flowchart TD
    START(["Game is ready to integrate"]) --> ASK{"Confirm with the user first:<br/>does the game serve ads?"}
    ASK -->|"yes"| ADSY["Serve ads<br/>isAdService: true<br/>SDK integration still mandatory"]
    ASK -->|"no"| ADSN["No ad calls / no ad revenue<br/>isAdService not enabled<br/>SDK integration STILL mandatory"]
    ADSY --> ENG{"Engine?"}
    ADSN --> ENG
    ENG -->|"H5 / three.js / Cocos 2.x-3.x"| SK["engine skill jogos-ENGINE-integration<br/>+ jogos-sdk-core"]
    ENG -->|"Unity WebGL"| UNI["examples/unity-demo<br/>+ page-side jogos-boot.js"]
    SK --> CORE
    UNI --> CORE
    CORE["Required: page-first boot (download in head, init+loadingStart on DOMContentLoaded)<br/>init → loadingStart → playable → loadingEnd<br/>ads (only if confirmed) / ranking / save / banner / IAP"]
    CORE --> GATE["Two gates<br/>python tools/verify_integration.py<br/>python tools/jogos_test.py"]
    GATE -->|"FAIL"| FIX["Fix the build and re-run"]
    FIX --> GATE
    GATE -->|"PASS"| ZIP["Web build as .zip<br/>first bundle PC 50MB / mobile 25MB, total 500MB"]
    ZIP --> ART["Assets: covers 1920x1080 + 800x800 via jogos-cover-art, each max 2MB<br/>promo mp4 max 50MB, English name chosen"]
    ART --> NAME{"check_game_name"}
    NAME -->|"DUPLICATE"| RN["Ask the user for another English name"]
    RN --> NAME
    NAME -->|"available: true"| UP["upload_cover + upload_video<br/>video status must be ready"]
    UP --> CG["create_game - step 1<br/>confirm isAiGame with the user"]
    CG --> SG["save_game_settings - step 2<br/>engine / platforms / V1.0.0<br/>isAdService follows the initial ads confirmation<br/>(true if ads confirmed, not enabled if declined)"]
    SG --> UG["upload_game_package<br/>4MB chunks → completeUrl"]
    UG --> GD["get_game until gameFileUrl is a real path<br/>errorCode 548 = success"]
    GD --> INREV{"get_publish_status<br/>already in review?"}
    INREV -->|"no"| QA{"qa.checks all passed?"}
    INREV -->|"yes, withdrawable"| WD["Withdraw the pending version<br/>MCP withdraw tool: PENDING"]
    WD --> QA
    INREV -->|"yes, not withdrawable"| WAIT["Wait for approval or rejection<br/>do not submit again"]
    WAIT --> RV
    QA -->|"no"| CS["Manual online QA in the console<br/>Preview with QATool → Options Save → Side columns Save → Submit<br/>agent hands off the QA info card + link"]
    CS --> QA
    QA -->|"yes"| PG["publish_game<br/>submits for review only"]
    PG --> RV{"Review result"}
    RV -->|"approved"| LIVE(["Listed on the store"])
    RV -->|"rejected"| FIX
```

The branches, and what to do at each one:

| Branch | Outcome | Action |
|---|---|---|
| Ads | yes / no | **Ask the user first, never guess.** SDK integration/lifecycle is mandatory in both branches; `isAdService` in `save_game_settings` follows the initial ads confirmation — ads confirmed: must be enabled (`true`); ads declined: does not need to be enabled. Only `true` + actual ad calls through the SDK earn, and only `true` adds `SAVE_SDK` to the gate. For an already-published update, keep the existing settings/ad behavior and skip the question unless the user explicitly asks — **except** when the update adds ad integration while ad service is disabled: explicitly ask the user whether to enable ad service (ask only, never decide) |
| Update adds ad integration | existing ad service disabled | Stop and explicitly ask the user whether to enable ad service — ask only, never decide on your own; leaving it off when the build uses ads causes review rejection |
| Engine | H5 / three.js / Cocos / Unity | Read the matching engine skill — the API is identical, the wrapper is not |
| Gates | PASS / FAIL | Non-zero exit means stop; explain every FAIL before continuing |
| `check_game_name` | `available` / `DUPLICATE` | Duplicate: stop, upload nothing, get another name — a duplicate is only rejected later at `create_game` |
| Already in review (`versionStatus = 0`) | withdrawable / not | Withdrawable: withdraw first (no MCP withdraw tool yet — console, then poll until `versionStatus` leaves `0`); not withdrawable: wait for approval or rejection, never submit twice |
| `qa.checks` | pass / missing | Missing items are manual console work (online QA: `Preview with QATool` → Options **Save** → Side columns **Save** → **Submit**; `SAVE_OPTION`, `SAVE_SDK`, demo pair). The agent must output the hand-off info card + QA link from [docs/online-qa.md](docs/online-qa.md); `publish_game` answers `GAME_VERSION_QA_ERROR` until it passes |
| Review | approved / rejected | Rejected: read `refuseMessage`, fix, upload a new version and resubmit |

Stage references: integration → [docs/main-flow.md](docs/main-flow.md) · gates →
[docs/acceptance.md](docs/acceptance.md) · publish → [docs/publish-mcp.md](docs/publish-mcp.md) and
[.agents/skills/jogos-publish/SKILL.md](.agents/skills/jogos-publish/SKILL.md) · online QA →
[docs/online-qa.md](docs/online-qa.md) and
[.agents/skills/jogos-online-qa/SKILL.md](.agents/skills/jogos-online-qa/SKILL.md).

### Notes that keep the flow honest

- **Confirm with the user whether the game serves ads before coding and before publishing — never
  guess.** "No ads" still requires the mandatory SDK integration and `init` → `loadingStart` →
  `loadingEnd`; it only means no ad calls and `isAdService` does not need to be enabled. Skip this for
  an already-published game being updated only; keep its existing settings unless the user explicitly
  asks — **except** when the update adds ad integration while ad service is disabled: explicitly ask
  the user whether to enable ad service (ask only, never decide).
- **Boot the SDK page-first**: `jogos-boot.js` in `<head>` starts the SDK download immediately and runs
  `init` + `loadingStart` on `DOMContentLoaded`, in parallel with engine/assets. Never download or
  initialize the SDK from game/engine code after the engine has booted — that makes loading serial.
- `whoami` / `get_user_info` first when you are not sure which developer account the token belongs to.
- `check_game_name` runs **before** any cover, video or package upload, and `create_game` re-validates
  the name once more.
- Confirm `isAiGame` (create) and the ads decision (which drives `isAdService` in settings) with the
  user; never copy them from the example. For an already-published update, reuse the existing
  settings and skip the confirmation unless the user explicitly asks to change them — **except** the
  newly added ad integration case: explicitly ask the user whether to enable ad service.
- If it is unclear whether the user wants a new game or an update to an existing game (for example,
  they only provide a zip or a project directory), do not guess — ask the user first.
- Resubmitting a new version: read `get_publish_status` first. A version in review
  (`versionStatus = 0`, `pendingReview: true`) must never be submitted again — withdraw it in the console
  when it is still withdrawable, otherwise wait for approval or rejection.
- `publish_game` only enters review. Going live is the platform's decision.
- **Online QA is the manual last gate**: after the last MCP step (`get_publish_status` / a
  `publish_game` `GAME_VERSION_QA_ERROR`), the agent must hand off the info card and link
  `https://developer.jogos.com/qa?gid={gid}&version=V1.0.0&project=reserveProject&tid={tid}` — `gid`
  = MCP `gameId`, `tid` = `whoami` / `get_user_info` `userId` (never guess). Developer walkthrough:
  [docs/online-qa.md](docs/online-qa.md).

---

## Before submission

Two gates: a static scan of the build output, and a runtime test in a real browser. Both exit
non-zero when something must be fixed.

### 1. Static scan

```bash
python tools/verify_integration.py <your-build-dir>
```

It checks SDK inclusion, init/loading order, pause/continuePlay, rewarded grant timing, banner
containers, save keys, mobile CSS and leftover debug code.

### 2. Runtime test (injected observer)

```bash
pip install playwright    # once; uses installed Chrome/Edge. No local browser: playwright install chromium
python tools/jogos_test.py <your-build-dir>
```

`tools/jogos_observer.js` is injected with Playwright `addInitScript`, so it runs before every page
script and **no game code changes are needed**. It hooks `JOGOS_SDK.init`, `game.loadingStart`,
`game.loadingEnd`, `game.pause`, `game.continuePlay`, `Storage.prototype.*` and `IDBFactory.open`,
then reports facts (never retries or fakes a call):

| # | Check | FAIL means |
|---|---|---|
| 1.1–1.2 | `init()` called and resolved | SDK missing, blocked, or init never settles |
| 1.3 | no save access before init resolved | business code touches localStorage / IndexedDB too early |
| 2.1 | `loadingStart` after init, `loadingEnd` after that | wrong order or missing either call (both mandatory) |
| 3.1 / 3.3 | blur → `game.pause()`, focus → `game.continuePlay()` | focus handling is missing |
| 3.2 / 3.4 | the game really stops and resumes | `pause()` was called but the game keeps running |
| 3.5 | visibilitychange pause/resume | neither window blur nor tab switch pauses the game |

`jogos_test.py` reports Unity's `/idbfs` and `UnityCache` IndexedDB as engine storage separately
(`1.3a`/`1.3b` WARN/INFO, not a `1.3` FAIL), so they are not mistaken for business saves.

```bash
python tools/jogos_test.py examples/h5-canvas --root .          # page loads ../../shared/*
python tools/jogos_test.py examples/cocos-demo/build/web-desktop
python tools/jogos_test.py http://127.0.0.1:8080/my-game/
python tools/jogos_test.py dist --headful --json report.json
```

`--root` serves a parent directory (needed when the page references `../shared/...`).

Engine pause state is read from `JogosBridge.isPaused`, `cc.game` / `cc.director`, Phaser's
`game.loop.running`, or your own `window.__JOGOS_GAME__.isPaused`. **Unity WebGL exposes none of
these** (`Time.timeScale` is not surfaced to JS), so check 3.2 falls back to WARN and asks for manual
confirmation that the game really stops and the audio mutes. Additionally, whenever a `game.pause()`
call is observed, the tool logs a separate check 3.2b (INFO level, never affects PASS/FAIL): it takes
two page screenshots ~350 ms apart and compares them byte by byte — identical frames hint the canvas
is frozen, differing frames mean nothing (UI/CSS animation keeps moving after gameplay stops).

Without Playwright you can still use the observer manually — load it first in `<head>` and add
`data-ui="1"` for an on-screen badge:

```html
<script src="/tools/jogos_observer.js" data-ui="1"></script>
```

Manual checklist: [docs/acceptance.md](docs/acceptance.md). Historical pitfalls: [docs/pitfalls.md](docs/pitfalls.md).

---

## Publishing to the store (MCP)

Passing both gates proves the build **runs**; it does not put the game on the store. The platform
exposes an MCP server for that half of the job:

> **The MCP server is the publishing channel only — it does not teach or perform SDK integration.**
> Before connecting, uploading or calling any publish tool, complete the integration flow in this
> repository: start at [`AGENTS.md`](AGENTS.md) (agent routing) or use this README as the developer
> overview, and follow the flow it routes you to. Never infer SDK integration rules from MCP tool
> descriptions.

```
https://www.jogos.com/api/mcp           # production
```

Fifteen tools, three scopes (`games:read` / `games:write` / `games:publish`):

```text
get_guidelines → list_catalog → check_game_name → upload_cover → create_game
              → upload_game_package → get_publish_status (qa) → publish_game
```

Cover assets: generate with the
[`jogos-cover-art` skill](.agents/skills/jogos-cover-art/SKILL.md) — landscape 16:9 1920×1080 and
square 1:1 800×800 are required (landscape first, **JPG/JPEG recommended**, each ≤ 2MB). Compress
generated covers with `python tools/compress_covers.py <files-or-dir> -o <out-dir>`.

Seven things to know before you start:

- **confirm ads with the user first (never guess)**: ask before changing code and before
  `save_game_settings` whether the game serves ads; SDK integration and lifecycle are mandatory either
  way. `isAdService` is linked to that initial ads confirmation — ads confirmed ⇒ must be enabled (`true`);
  ads declined ⇒ it does not need to be enabled; for an already-published update, skip the question and
  keep existing settings unless the user explicitly asks — **except** when an update adds ad
  integration while ad service is disabled: explicitly ask the user whether to enable ad service
  (ask only, never decide)
- **check the game name first**: `check_game_name` must return `available: true` before any cover,
  video or package is uploaded — a duplicate is only rejected later, at `create_game`
- uploads are **two-step tickets**: the tools return a one-time URL and the bytes are POSTed there,
  never passed as tool arguments
- `publish_game` submits for review only; it never publishes directly
- submission is gated by the manual online QA in the developer console (`qa.checks`): `SAVE_OPTION`
  (Options saved), `SAVE_SDK` when ads are enabled (Side columns SDK detection), plus the demo pair
  for buy-out; when items are missing (or `publish_game` answers `GAME_VERSION_QA_ERROR`), the agent
  must output the hand-off info card + link
  `https://developer.jogos.com/qa?gid={gid}&version=V1.0.0&project=reserveProject&tid={tid}` —
  walkthrough: [docs/online-qa.md](docs/online-qa.md)
- `isAiGame` on `create_game` is developer-set (`1` = AI game): purely a game type marker for
  platform categorization, no other behavior attached
- **optional modules in `save_game_settings` stay off by default**: within `save_game_settings`, only
  the ads decision needs user confirmation; enable the user-module option only when the game actually
  uses the item shop, friend relationships or has its own game server — enabling it requires
  integrating the [Jogos user system](https://docs.jogos.com/guide/sdk/user.html)

Ads: **every game must integrate the Jogos SDK**, but a game that serves no ads earns nothing. To
monetize, the user must confirm they want ads; then integrate the SDK + ad calls **and** pass
`"isAdService": true` to `save_game_settings` — only then do the in-game ad APIs work. If the user says
no ads, keep the mandatory SDK integration, make no ad calls and leave `isAdService` off (do not enable
it). For an already-published update, keep the existing `isAdService` value and ad behavior; do not
change them unless the user explicitly asks. **Exception:** if the updated build adds ad integration
while the existing listing has ad service disabled, explicitly ask the user whether to enable ad
service — ask only, never decide; leaving it off causes review rejection.

Setup, verified response shapes, status codes and the open questions for the platform:
[docs/publish-mcp.md](docs/publish-mcp.md).
Agent-facing procedure: [.agents/skills/jogos-publish/SKILL.md](.agents/skills/jogos-publish/SKILL.md)
· online QA: [.agents/skills/jogos-online-qa/SKILL.md](.agents/skills/jogos-online-qa/SKILL.md)
· cover art: [.agents/skills/jogos-cover-art/SKILL.md](.agents/skills/jogos-cover-art/SKILL.md).

---

## Platform requirements (summary)

- Store covers: landscape 1920×1080 + square 800×800, **JPG/JPEG recommended**, each ≤ 2MB
- **Every game must integrate the Jogos SDK** — ads are optional but must be confirmed by the user
  for new integrations (never guessed): `isAdService` is enabled only when ads were confirmed, never
  assumed; an already-published update keeps its existing settings — **except** when the update adds
  ad integration while ad service is disabled, then explicitly ask the user whether to enable ad
  service (ask only, never decide)
- Ads may only be requested through the Jogos SDK; **any third-party ad SDK is forbidden**
- Interstitial only on level transitions/player death/map loading; never on button clicks or during combat
- Every game must call `init` and complete `loadingStart` → `loadingEnd`; a free game without ads still
  integrates the SDK and lifecycle, it just serves no ads
- First bundle: PC ≤ 50MB, mobile ≤ 25MB; total: PC ≤ 500MB, mobile ≤ 250MB
- Must support Chrome / Edge and touch on mobile; desktop defaults to landscape
- English support is required (top-3 rejection reason)

Full requirements: [docs/requirements.md](docs/requirements.md).
