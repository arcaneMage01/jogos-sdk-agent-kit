---
name: jogos-sdk-core
description: Core integration contract for the Jogos platform SDK (HTML5 build, jogos-sdk-v1.js). Read this first for any work involving Jogos / JOGOS_SDK / jogos-sdk-v1.js / platform ads / rewarded video / interstitial / banner / cloud save / leaderboard / achievements / IAP / CDK, or when debugging error 460, ad rate limits (500) or save-sync issues. Applies to H5, Cocos, three.js, Phaser, Construct and PlayCanvas; Unity uses the Unity-specific docs in examples/unity-demo.
---

# Jogos SDK Core Contract (Web / HTML5)

> **SDK integration and the lifecycle are mandatory for every published game — only ad serving is
> optional.** Before changing code, confirm with the user whether the game serves ads (never guess).
> `isAdService` is linked to that initial ads confirmation: ads confirmed ⇒ it must be enabled (`true`); ads
> declined ⇒ it does not need to be enabled. "No ads" means no ad calls; it does **not** remove the
> SDK or the mandatory `init` → `loadingStart` → `loadingEnd` lifecycle.
> **Already-published game (updates only):** if the user is only integrating or updating an existing
> published game, skip the setup confirmation and do not change any existing settings (`isAdService`,
> `save_game_settings`, ...) unless the user explicitly asks; keep the current settings and ad behavior.

This skill covers **protocol and semantics only** and is engine-agnostic. Pair it with the engine skill:

| Engine | Skill |
|---|---|
| Vanilla H5 / Canvas / Phaser / Construct | `jogos-h5-integration` |
| Cocos Creator 2.x / 3.x | `jogos-cocos-integration` |
| three.js / PlayCanvas / Babylon | `jogos-threejs-integration` |
| Unity WebGL | `examples/unity-demo/README.md` + `DEMO.md` |

## 0. Choose the implementation path

- **H5 / three.js / other Web engines** → put `shared/jogos-boot.js` in `<head>` for the page-first
  boot, then use `shared/jogos-bridge.js` (lifecycle, pause, ad throttling and save are already wrapped).
- **Cocos Creator** → prefer the platform-provided `JogosSDK.ts` + `jogos-sdk.esm.ts`
  (see `examples/cocos-demo/assets/scripts/jogos/`) plus `jogos-boot.js` in the build template
  `index.html` (see `examples/cocos-demo/build-templates/web-mobile/`).
- **Unity WebGL** → `jogos-boot.js` in the integrator's own `index.html` `<head>` + the C# SDK.
- Do not reinvent the wrapper. Reuse first, then trim.

## 1. Load the SDK (page-first)

```html
<!-- index.html <head>, BEFORE any stylesheet and before the game/engine scripts -->
<script src="jogos-boot.js"></script>
```

- `jogos-boot.js` starts the `jogos-sdk-v1.js` download **immediately** (same tick, in parallel with
  the engine/game bundle and assets), then calls `init()` and `game.loadingStart()` on
  `DOMContentLoaded`. The engine never waits for the SDK script to finish before loading, and the game
  never downloads the SDK from scene/game code after the engine has already booted.
- Exposed promises your game/engine wrapper should consume instead of calling `init` again:
  `window.JOGOS_SDK_BOOT_PROMISE` (resolves `systemInfo` after `init` + `loadingStart`),
  `window.JOGOS_SDK_INIT_PROMISE`, `window.JOGOS_SDK_LOADING_START_PROMISE`.
- H5 / three.js / Cocos: use `shared/jogos-boot.js` (copy it next to the built `index.html`; Cocos
  projects can place it in `build-templates/web-mobile/`). Unity: use
  `examples/unity-demo/Assets/WebGLTemplates/Jogos/TemplateData/jogos-boot.js`.
- Manual raw equivalent, if you cannot use the boot script: start the script request from `index.html`
  and register
  `document.addEventListener('DOMContentLoaded', async () => { await window.JOGOS_SDK.init(); await window.JOGOS_SDK.game.loadingStart(); });`
  — never call `init()` after the engine boots or after assets finish loading.
- On an embedded Jogos domain (`*.jogos*.com`), official wrappers load
  `//www<host>/sdk/jogos-sdk-v1.js`; everything else falls back to
  `https://sdk.jogosfans.com/jogos-sdk-v1.js` (and `https://www.jogos.com/sdk/jogos-sdk-v1.js`).
- Both are acceptable. **Never hard-code an internal URL that may 404.**
- On `localhost` the SDK simulates ads by itself; no extra mock is needed. Use `?mock=1`
  only when the script cannot be loaded at all, and **never treat mock results as acceptance evidence**.

## 2. Startup flow (mandatory lifecycle)

```js
// Page (<head>): jogos-boot.js starts the download now, then on DOMContentLoaded:
//   await window.JOGOS_SDK.init();
//   await window.JOGOS_SDK.game.loadingStart();

// Game code: load assets IN PARALLEL with the page boot, then await it
const bootPromise = JogosBridge.boot();   // reuses window.JOGOS_SDK_BOOT_PROMISE
await loadFirstBundleAndScene();          // parallel with SDK download / init
const info = await bootPromise;
if (!info) { /* continue without ads / handle failure */ }
await JogosBridge.loadingEnd();           // required: when the player can act
```

- Calling anything before `init` throws
  `460 Can only be called after the successful call of the JOGOS_SDK.init method`.
- Call `init` exactly once. Duplicate calls hit the platform again, so the page boot caches the
  promises and wrappers must reuse `JOGOS_SDK_INIT_PROMISE` / `JOGOS_SDK_BOOT_PROMISE`.
- **`loadingStart` / `loadingEnd` are mandatory**, in the order
  "init → `loadingStart` → first bundle/scene loaded → `loadingEnd`" (for every game, ads or not).
- Call `loadingEnd` once the player can start playing. `Start` of the first playable
  scene, a scene-load-finished callback, or any equivalent game-ready point is fine; no exact-frame
  requirement, but do not report before the game is actually playable.
- **Unity WebGL**: load `jogos-sdk-v1.js` **and** call `init('Unity')` from the page, before the Unity
  loader runs. Insert `<script src="jogos-boot.js"></script>` as the first script of the integrator's own
  `index.html` `<head>` (before any stylesheet; custom Unity template, preprocessor or post-build step —
  their choice). `examples/unity-demo/Assets/WebGLTemplates/Jogos/` is only a reference example, not a
  requirement. The script starts the SDK download immediately, then on `DOMContentLoaded` calls
  `init('Unity')` and `game.loadingStart()`. C# does not execute until wasm/data download, wasm compile
  and engine boot finish, so a download or `loadingStart` triggered from `StartLoad.Start()` is late by
  design: it adds a serial wait after the engine is already up. The C# `JogosSDK.Init` only consumes the
  page-side promise. Report `loadingEnd` once the game is playable.
- **A failed `init` must never hang the game.** Offline pages, ad blockers and games opened outside the
  platform all fail it; pass an error callback / timeout and continue without ads.

- Paid (buy-out) games: `init` must complete in the **first startup scene** and you must await the callback,
  otherwise piracy detection does not work.

## 3. Modules

| Module | Purpose | Key APIs |
|---|---|---|
| `game` | loading/pause/happy time/ranking/achievements/share/invite | `loadingStart` `loadingEnd` `pause` `continuePlay` `happytime` `commitRankingData` `openRankingDialog` `commitAchievementsData` `openAchievementsDialog` `exchangePrizes` `share` |
| `user` | Signed-in user | `getUser` `getUserToken` `getPublicKey` |
| `ad` | Video ads | `requestAd('rewarded'\|'midgame', callbacks)` `getRewardAdCount` `hasAdblock` |
| `banner` | Banners | `requestBanner(id, style)` `clearBanner(id)` `clearAllBanners` |
| `payment` | IAP / buy-out | `buyGoods` `buyOut` `getOrderDetail` `getOrderList` `deliverGoods` `subscribeOrderPaid` |
| `gameItem` | Items | `getUserGameItems` `addGameItem` `subtractGameItem` `openBuyGameItemsDialog` `subscribeGameItemChange` |
| `data` | Cloud save | The SDK mirrors localStorage / idbfs automatically; manual entry point is `game.synchronizeToCloud` |

Full signatures and types: `references/api.md`.

## 4. Ad semantics (where integrations break)

> Ads are optional but **must be confirmed with the user** before implementation and before
> `save_game_settings` (never guess). `isAdService` is linked to that initial ads confirmation: if the
> user confirmed ads, it MUST be enabled (`true`) and ad calls go only through the Jogos SDK; if the
> user declined ads, it does not need to be enabled and no `requestAd`/banner calls are made. The
> mandatory SDK integration and lifecycle always remain.
> **Already-published updates:** skip this confirmation and keep the existing settings/ad behavior
> (`isAdService`, `save_game_settings`, ...) unless the user explicitly asks to change them.

```js
const cb = {
  onstarted:  () => {},        // may be skipped
  onfinished: () => {},        // the only signal you may grant a reward on
  onerror:    (e) => {},       // do NOT grant; e may be {code,message} or a string
};
window.JOGOS_SDK.ad.requestAd('rewarded', cb);  // rewarded
window.JOGOS_SDK.ad.requestAd('midgame', cb);   // interstitial
```

Hard rules:

1. **Grant rewards only in `onfinished`**; never in `onerror`. The platform audits
   "ad closed but reward granted".
2. Do not assume `onstarted` always fires first; a direct `onfinished` path exists.
3. Pause the game and mute audio during ads, and block input until `onfinished` / `onerror`.
   The Cocos/Unity SDK does this for you; **on H5 you must implement it yourself**.
   On H5 / three.js also pause the **background music** yourself in the pause/resume hooks
   (`onPause` / `onResume`) — it has no global audio pause and must not play under the ad audio.
   Short SFX are too brief to matter.
4. Only one ad request may be in flight. Use an in-flight lock, otherwise double clicks cause
   platform errors.
5. Interstitial minimum gap is usually 60 s; too frequent calls throw
   `500 At least a ${time} second interval is required to display new advertisements`.
6. Rewarded ads are typically capped at 50 per user per day; exceeding it throws
   `500 You can only watch up to ${max} rewarded ads per day`. Use `getRewardAdCount()` to hide the button early.
7. Placement: interstitial only on **level end / death / map load**; never on navigation buttons,
   during combat, or on the buy-out page.
8. Ad blockers: let the player keep playing, only gently limit premium features, and label the
   restricted spot with "Unavailable while an ad blocker is active". Do not show full-screen popups.

## 5. Banner rules

> Unity uses the `JogosBanner` prefab/component; Cocos uses `JogosBannerUI` + `BannerUI.prefab`.
> **Only engines other than these two** use the H5 DOM approach below.
> Reason: a web-layer banner does not follow the engine canvas, so position/size must be
> re-synced by the engine whenever the viewport changes.

```js
await window.JOGOS_SDK.banner.requestBanner('banner-container'); // id must equal the DOM container id
await window.JOGOS_SDK.banner.clearBanner('banner-container');
await window.JOGOS_SDK.banner.clearAllBanners();
```

- The container must have an explicit width/height. Only 5 standard sizes are allowed:
  728×90 / 300×250 / 320×50 / 468×60 / 320×100.
- At most 2 banners at the same time. Re-requesting the same id counts as a refresh;
  **a second request within 60 s throws 500**.
- The banner must not cover UI/buttons, and the hosting screen should stay visible for at least 20 s.
- Local testing does not show real ads; verify in the developer console QA preview environment.

## 6. Save rules

- Use **stable, game-prefixed** localStorage keys (e.g. `mygame.save.v1`).
  The SDK mirrors any key without the `JOGOS` prefix to the cloud, **you do not write sync logic**.
- **Unity (IndexedDB)**: the SDK syncs `/idbfs/{hash}` and `/idbfs/{hash}/PlayerPrefs` by default.
  **The key should be `PlayerPrefs`** because only that key is synced automatically. Any other
  IndexedDB key/database must be configured in the developer console (database name / table / cache key),
  otherwise the save is silently not synced.
- **H5 / Cocos (localStorage)**: use it normally, but **read/write only after `init` succeeds**.
  Reading before init returns empty/guest data, which looks like a progress rollback.
- Do not build your own upload queue, and do not call `synchronizeToCloud()` frequently
  (1/minute limit; the SDK also debounces 1 s). Call it manually only when saves do not use
  localStorage or when you need a forced checkpoint.
- Saves have a size limit. If the console warns about approaching the limit, trim your keys.
- Guests can save too; after login the SDK migrates local saves to the account and rolls back when
  logging out.
- In the submission form, "how the game saves progress" must select the Jogos SDK data module,
  otherwise cloud save is disabled.

## 7. Time / device / language

- Calibrate every event countdown with `systemInfo.serverTime` instead of raw `Date.now()`:

```js
const offset = systemInfo.serverTime - Date.now();
const now = () => Date.now() + offset;
```

- Use `deviceType` (`desktop` / `tablet` / `mobile`) to switch control hints, `language` for
  localization, and `bannerIntervalTime` / `midgameIntervalTime` to pace ads.

## 8. Common error codes

| Error | Meaning | Handling |
|---|---|---|
| `460 Can only be called after ... init` | Called before init finished | Await init before any call |
| `401 Unauthorized` | User not signed in / frozen | Catch it, continue as guest, never hard-block |
| `500 At least a N second interval ...` | Ad rate limit | Add local cooldown, ignore this request |
| `500 You can only watch up to N rewarded ads per day` | Daily cap | Hide the button, tell the player to come back tomorrow |
| `500 At most two banners ...` | Too many banners | At most 2 at once |
| `500 The time for each call to method requestBanner cannot exceed ...` | Banner refresh too fast | Wait 60 s before refreshing |

## 9. Acceptance

```bash
python tools/verify_integration.py <build-dir>   # static scan
python tools/jogos_test.py <build-dir>           # runtime: init / storage order / pause
```

`jogos_test.py` injects `tools/jogos_observer.js` before every page script, so it needs no game
code changes. It must pass:

1. `init` resolves, and **no localStorage / IndexedDB access happened before it** (engine boot
   writes such as Cocos `storage` or Unity `/idbfs` are reported separately as INFO/WARN)
2. `loadingStart` after init and `loadingEnd` after that — both mandatory, `[SKIP]` is not acceptable
3. window blur calls `pause()` **and the game really stops**, focus calls `continuePlay()`

If the engine's pause state cannot be read from JS (Unity WebGL), the row is a WARN and needs a
manual check. Custom engines can expose `window.__JOGOS_GAME__ = { isPaused: false }` to make it a
hard PASS/FAIL.

Then walk through `docs/acceptance.md` manually: loading overlay → playable → pause/resume → ads →
save round-trip → no `Uncaught`.

## References

- `references/api.md` — full API, types, callback semantics
- `references/pitfalls.md` — 33-item checklist
- `../../../docs/main-flow.md` — main flow: ads / banner / ranking / cloud save / IAP dedupe
- `../../../docs/quickstart.md` — per-engine integration path
- `../../../examples/` — four runnable projects (H5 / Cocos / three.js / Unity)
