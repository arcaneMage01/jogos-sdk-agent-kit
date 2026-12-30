# Jogos SDK integration pitfalls

Format: **symptom → cause → fix**. Items marked 💥 are frequent submission/production incidents.

> **SDK integration is mandatory for every game; serving ads is optional but must be confirmed with the
> user (never guessed).** Every game, including a free game with no ads, must complete
> `init` → `loadingStart` → `loadingEnd`.
> **Already-published game (updates only):** skip the ads confirmation and keep the existing
> settings/ad behavior; do not change `save_game_settings` / `isAdService` unless the user explicitly
> asks.
> **Update exception — newly added ad integration:** if the updated build adds ad integration while
> the existing listing configuration has ad service disabled, explicitly ask the user whether to
> enable ad service — ask only, never decide on your own; leaving it off causes review rejection.

***

## 1. Lifecycle

> `init`, `loadingStart` and `loadingEnd` are all **mandatory** for every game. The required order is:
> `loadingStart` after `init`, `loadingEnd` once the first bundle + first scene are loaded.

### 1. 💥 `460 Can only be called after the successful call of the JOGOS_SDK.init method` right at startup

**Symptom**: the first SDK log is 460 and ads/saves are all broken.
**Cause**: `init()` is async, but `loadingStart`, `getUser` or `requestAd` run before it resolves.
**Fix**: put every SDK call after `await init()`; expose a single `ready` promise.

```js
const ready = JOGOS_SDK.init();
const startLoading = async () => { await ready; return JOGOS_SDK.game.loadingStart(); };
```

### 2. `init` called multiple times / returns `null`

**Symptom**: the platform receives multiple init calls, especially on refresh or scene re-entry.
**Cause**: every scene script calls init in `onLoad`.
**Fix**: singleton + cached promise, as in `examples/cocos-demo/assets/scripts/jogos/JogosSDK.ts`:

```ts
private _sdk; // non-null means in-flight or finished
async init() {
  if (this._cached) return this._cached;
  if (this._sdk) return null;      // in-flight, ignore duplicate calls
  this._sdk = await loadSdk();
  this._cached = await this._sdk.init();
  return this._cached;
}
```

### 3. Missing `loadingStart` / `loadingEnd` (breaks the required lifecycle)

**Symptom**: the console does not show loading duration, and the required SDK lifecycle is incomplete.
**Cause**: only `init` was integrated.
**Fix**: call `loadingStart` right after `init` resolves and `loadingEnd` once the game is actually
playable. Both are mandatory for every game, including free games without ads.

**Start the SDK page-first (all engines) — never from game/engine code after the engine boots.**
Put `<script src="jogos-boot.js"></script>` as the first script in `index.html` `<head>`, before any
stylesheet and before the engine/game scripts. It starts the `jogos-sdk-v1.js` download in the same
tick (parallel with the engine bundle / `.wasm` / assets), then calls `init()` + `loadingStart()` on
`DOMContentLoaded`; game code only consumes the page-side promise and reports `loadingEnd` when
playable.

- H5 / three.js: `shared/jogos-boot.js` + `shared/jogos-bridge.js` (`JogosBridge.boot()` reuses it).
- Cocos: copy `shared/jogos-boot.js` into `build-templates/web-mobile/` with a custom `index.html`
  (reference: `examples/cocos-demo/build-templates/web-mobile/`).
- Unity: copy `jogos-boot.js` from `examples/unity-demo/Assets/WebGLTemplates/Jogos/TemplateData/`
  (the provided template folder is only a reference example; a custom template, preprocessor, or
  post-build insertion is equally valid) and make it the first script of the integrator's own
  `index.html` `<head>`.

C#/scene scripts do not run until the engine has booted, so a download or report started in C# or
`onLoad` both shortens the measured duration and adds a second serial wait at the end of the funnel.

**Bound `init` with a timeout as well.** `init` only resolves - when the page is embedded and the host
never answers `@sdk/init`, the promise stays pending forever (the internal 10 s guard only redirects
`games_*` hosts), and a loading screen that awaits it hangs for good. Use 10 s for the script request,
12 s for `init`, plus a C# guard so the game always starts without ads.

### 4. 💥 `loadingEnd` called too early

**Symptom**: 1–2 seconds of black/white screen after entering the game; players think it froze.
**Cause**: reporting before the first playable scene/UI is actually ready.
**Fix**: call it once the player can start playing. The `Start` of the first playable scene, a
"scene load finished" callback, or any equivalent game-ready point is fine; there is no need to wait for
an exact frame or shader warm-up. If the first screen is still blank, move the call slightly later.

### 5. `loadingEnd` called too late

**Symptom**: the player has played for tens of seconds but the reported load time is still long.
**Cause**: calling `loadingEnd` after the tutorial or at the first level start.
**Fix**: call it as soon as the main menu or first level is operable.

***

## 2. Ads

### 6. 💥 Relying on fixed `onstarted → onfinished` ordering

**Symptom**: rewards never arrive, or the ad is treated as finished the moment it opens.
**Cause**: the platform may **skip `onstarted` and go straight to `onfinished`**.
**Fix**: treat only `onfinished` as success; never require `onstarted` in your state machine.

### 7. 💥 Granting rewards in `onerror`

**Symptom**: players get free rewards on no-fill/blocked ads and the submission is rejected.
**Cause**: granting in the error branch "for a better experience".
**Fix**: never grant on `onerror`; show "ad unavailable, try again later" and offer a coin-purchase alternative.

### 8. 💥 Game does not pause or mute during ads (guaranteed on H5)

**Symptom**: game audio keeps playing and the character keeps moving during the ad; review rejects it.
**Cause**: the Cocos/Unity SDK pauses automatically, **the HTML5 build does not**. On the platform an ad
plays without firing `window.blur`, so a blur-based pause never runs.
**Fix**: drive pause/resume from the ad lifecycle itself — pause and mute before requesting (and again in
`onstarted` in case something resumed), restore in `onfinished` / `onerror`. While an ad is in flight,
ignore `window.focus` / `visibilitychange` resume events; only the ad callback may resume.
`shared/jogos-bridge.js` already does this; `tools/jogos_test.py` 4.1 / 4.2 verify it.

**Sound on H5 / three.js**: unlike Cocos (`cc.game.pause()` stops engine audio), plain H5 / WebGL has no
global audio pause, and the bridge does **not** touch your audio. Pause your **background music** yourself
in `JogosBridge.onPause` / `onResume` (suspend the `AudioContext` or pause the BGM element) — otherwise it
keeps playing under the ad audio. Short SFX can be ignored.

### 9. Buttons stay clickable during ads, causing duplicate requests

**Symptom**: double-clicking "Watch Ad" throws `500` or opens two ads.
**Cause**: no in-flight lock.
**Fix**: set `adInFlight=true` and disable the button on request; release it in the callbacks.

### 10. 💥 Interstitial throws `500 At least a N second interval is required...`

**Symptom**: occasional errors when switching levels.
**Cause**: multiple interstitial requests within 60 seconds for the same player.
**Fix**: add a local cooldown (`systemInfo.midgameIntervalTime`) and skip while cooling down;
never request unconditionally on every death or scene switch.

### 11. Interstitial placed at the wrong time

**Symptom**: submission rejected for "ads interrupting gameplay".
**Cause**: showing an interstitial on button clicks, during combat or during menu navigation.
**Fix**: only on level transitions, player death or map loading. **Do not show at level start**
(it belongs at the end of the previous level).

### 12. Rewarded ads have no alternative and no cooldown

**Symptom**: rejected for "forcing players to watch ads".
**Cause**: rewards are ad-only and the button pops constantly.
**Fix**: provide a coin-purchase alternative, add a cooldown/daily limit, and show "try again later" on failure.

### 13. Daily rewarded cap not handled

**Symptom**: clicking the button does nothing.
**Cause**: the daily cap of 50 is exceeded; the SDK errors but the game shows nothing.
**Fix**: use `ad.getRewardAdCount()` at startup or key moments; hide/grey the button with an explanation at 0.

***

## 3. Banner

### 14. 💥 Banner does not show

**Symptom**: `requestBanner` resolves but no ad appears.
**Cause**: the container has no width/height (a `div` is 0 tall by default), is `display:none`, or is clipped by a parent.
**Fix**: give the container one of the standard fixed sizes (300×250 / 320×50 / 728×90 / 468×60 / 320×100).

### 15. More than 2 banners at once

**Symptom**: `500 At most two banners can be displayed at the same time`.
**Cause**: several screens each mount a banner without clearing on scene changes.
**Fix**: keep only 1–2 containers globally and call `clearBanner` when leaving a screen.

### 16. Same id requested twice within 60 seconds

**Symptom**: `500 The time for each call to method requestBanner cannot exceed ...`.
**Cause**: calling `requestBanner` every time a screen is shown.
**Fix**: request the same id only on first display / size change and reuse it afterwards; add a local 60s throttle.

### 17. Banner covers the controls

**Symptom**: review rejects it for "ad covering UI".
**Cause**: the container sits over the thumb area, joystick or buttons.
**Fix**: place it in empty space on a screen that stays visible ≥20 seconds; keep it out of the bottom
safe area on mobile and verify with a device screenshot.

### 18. Drawing a fake banner inside the canvas

**Symptom**: no real ad can be served; the integration is effectively missing.
**Cause**: assuming it is an in-game texture.
**Fix**: you must use a **DOM container** + `banner.requestBanner(id)`; engine nodes only define its position.

***

## 4. Save / cloud sync

### 19. 💥 Writing your own cloud sync alongside the SDK

**Symptom**: occasional rollbacks, duplicate syncs and platform-side data flapping.
**Cause**: the SDK already hooks `localStorage`, but the game also calls `synchronizeToCloud` or builds a queue.
**Fix**: use a stable localStorage key and let the SDK mirror it; keep a single source of truth.

### 20. Calling `synchronizeToCloud` frequently

**Symptom**: platform throttling; queued uploads.
**Cause**: calling on every save or every level.
**Fix**: ≤1 per minute; many projects do not need manual calls at all.

### 21. Unstable save keys

**Symptom**: every launch starts a new save.
**Cause**: keys contain timestamps, random numbers, or inconsistent `version` casing.
**Fix**: use a fixed format like `<game>.<slot>.v1`; migrate data on version upgrades instead of changing the key.

### 22. Save exceeds the size limit

**Symptom**: a console warning, then no more backups.
**Cause**: stuffing whole levels/replays/logs into localStorage.
**Fix**: store only essential progress; configure cache keys in the console to sync only specific keys.

### 23. Startup hard-depends on `getUser()`

**Symptom**: the game hangs on login for guests or network errors.
**Cause**: treating user info as mandatory.
**Fix**: fall back to the guest flow on failure; only ranking/IAP require login.

***

## 5. Time / compatibility / local debugging

### 24. Using local `Date.now()` for event countdowns

**Symptom**: changing the system clock farms event rewards.
**Cause**: no server-time calibration.
**Fix**: `offset = systemInfo.serverTime - Date.now()`, then always use `Date.now() + offset`.

### 25. Long-press selection / context menu / page scrolling on mobile

**Symptom**: long press opens a selection box, pinch zoom, or dragging scrolls the page away.
**Cause**: missing basic CSS and event interception.
**Fix**:

```css
body { -webkit-user-select: none; user-select: none; overscroll-behavior: none; }
```

```js
window.addEventListener('wheel', e => e.preventDefault(), { passive: false });
document.addEventListener('contextmenu', e => e.preventDefault());
```

### 26. Debugging over `file://` or a caching static server

**Symptom**: code changes do not appear after refresh; the SDK behaves unexpectedly.
**Cause**: browser cache / non-HTTP protocol.
**Fix**: use `python tools/serve.py` from this repo (it sends `Cache-Control: no-store`).

### 27. Verifying ads on localhost

**Symptom**: "ads" work locally but not in production, or the QA environment shows no ads at all.
**Cause**: localhost uses simulated ads; the QA preview environment **intentionally disables ads** before launch.
**Fix**: verify ad behavior only through the developer console QA tool or the real delivery path;
locally only verify the flow and callbacks. The QA tool walkthrough is in [online-qa.md](online-qa.md).

### 28. Pause/resume not paired

**Symptom**: coming back from the background freezes the game or time stops.
**Cause**: `pause` on blur but no `continuePlay` on focus, or a blur during loading froze the engine.
**Fix**: pair calls behind a `hostPaused` flag; **ignore every blur before `loadingEnd`**.
Also, some browsers do not dispatch `window.blur/focus` when switching tabs, so use
`document.visibilitychange` as a fallback (hidden → pause, visible → resume); do not rely on blur/focus alone.

### 29. Buy-out game does not init in the first scene

**Symptom**: pirated copies remain playable, or the purchased version cannot be enabled.
**Cause**: initializing only in the second scene.
**Fix**: finish init and await the callback in the first startup scene before running any game logic;
keep the trial/full version numbers consistent.

### 30. Integrating third-party ad SDKs

**Symptom**: immediate rejection with no feedback.
**Cause**: trying to add extra ad revenue.
**Fix**: in the Jogos build, disable/compile out every third-party ad SDK and promotion link; only Jogos SDK ads may run on the platform. Multi-platform projects can keep other SDKs behind platform macros.

***

## 6. Banner and cloud save (engine differences)

### 31. 💥 Calling the H5 `banner.requestBanner` inside Unity / Cocos

**Symptom**: the banner drifts, stretches or covers UI after a resolution change, and refreshing the same
position throws 500.
**Cause**: a web-layer banner does not follow the engine canvas; the page does not know the in-game layout changed.
**Fix**:

- Unity uses the `JogosBanner` prefab/component (`Resources/JogosBanner.prefab`);
- Cocos uses `JogosBannerUI` + `BannerUI.prefab`;
- Only engines outside H5/Cocos/Unity (e.g. three.js, Phaser) use the H5 API and handle resize syncing themselves.

### 32. 💥 Unity cloud save uses a key other than `PlayerPrefs`

**Symptom**: the save exists locally but is lost on another device or after clearing the cache.
**Cause**: the SDK only auto-syncs `/idbfs/{hash}` and `/idbfs/{hash}/PlayerPrefs`; other IndexedDB keys
are not configured in the developer console, so nothing is synced.
**Fix**: prefer `PlayerPrefs` for Unity progress; if custom storage is required, configure the database
name / table name / cache key in the console.

### 33. 💥 Reading `localStorage` before `init`

**Symptom**: startup reads empty or guest data, then overwrites cloud progress — a rollback.
**Cause**: `init` has not yet restored cloud data into localStorage, so the read hits stale/empty local values.
**Fix**: perform every storage read/write after `init` succeeds; in the loading scene, wait for init before loading the save.

### 34. 💥 Unity `.jslib` helpers vanish in `framework.js` (`ReferenceError: isEnabled is not defined`)

**Symptom**: C# calls `JogosSDK_IsEnabled` / `JogosSDK_Init` and the browser throws
`ReferenceError: isEnabled is not defined` (or `loadSdk` / `sendToUnity` is not defined). Init never
resolves and the game hangs on the loading screen.
**Cause** (verified against Unity 2021.3's bundled Emscripten `src/modules.js` and `src/jsifier.js`):
`LibraryManager.load()` evaluates the `.jslib` with `eval()` inside a temporary function scope and then
discards it. `jsifier` emits **only** `mergeInto` function properties reachable from C# `DllImport`
symbols (plus their `__deps` and `__postset` snippets), stringified via `Function.toString()`.
Top-level `function`/`var` helpers, IIFE scopes, custom `mergeInto` helper properties, and even
non-DllImport `mergeInto` entries (such as `JogosSDK_wait` when called only from JS) are not emitted.
**Fix**:

- Inject shared helpers once via `JogosSDK_IsEnabled__postset` and declare
  `JogosSDK_Xxx__deps: ['JogosSDK_IsEnabled']` on the other entries. Do not wrap the file in an IIFE and
  do not rely on non-DllImport `mergeInto` entries from JS (`tools/build_unity_jslib.py` does this).
- Never rely on `_JogosSDK_load()` or `_JogosSDK_wait()` cross-entry calls without listing them in
  `__deps`; use top-level helpers (`getSdk()` / `jogosWait()`) inside the postset block.
- Verify quickly with `node tools/test_unity_jslib.js <jslib> <C# dir>` (simulates Emscripten linking
  without a 10-minute Player build). `verify_integration.py` also checks this statically.

### 35. 💥 Unity `SendMessage` from `.jslib` throws `MissingMethodException` on `int` callbacks

**Symptom**: `JSLibCallback_HasAdblock(int result)` (or `JSLibCallback_GetRewardAdCount(int count)`)
logs `MissingMethodException: Method '...JSLibCallback_HasAdblock' not found` even though the method
exists on the `JogosSDKSingleton` component.
**Cause**: Unity WebGL's `SendMessage` JS bridge (in `framework.js`) dispatches by JS `typeof`:
`string` goes to `_SendMessageString` (matches only `string`/parameterless methods), whereas a JS
`number` goes to `_SendMessageFloat` (matches numeric C# parameters such as `int`). Converting results
to strings with `'' + payload` therefore breaks `int` callbacks.
**Fix**: in `sendToUnity`, pass booleans as JS numbers (`payload ? 1 : 0`) and numbers unchanged
(`typeof payload === 'number' ? payload`), and only stringify objects (`JSON.stringify`) and strings.
Verified in a real Unity 2021 WebGL build via Playwright: passing `"1"` threw `MissingMethodException`,
passing `1` (number) invoked `JSLibCallback_HasAdblock(int)` with zero errors.


### 36. ⚠️ Startup `2 FS.syncfs operations in flight` and rare `null function` on first-run IndexedDB mount

**Symptom**: Unity WebGL console warns `warning: 2 FS.syncfs operations in flight at once`; on rare runs
(~1 in 5 fresh browser profiles) startup aborts with `RuntimeError: null function` / `table index is out of bounds`
inside IDBFS `reconcile` (`index.openKeyCursor.onsuccess`) and `loadingEnd` is never reached.
**Cause**: Unity's own `/idbfs` mount performs an initial `FS.syncfs(populate)` while another save/init path
starts a second `FS.syncfs` concurrently. Emscripten's IDBFS reconcile is not safe to run twice in parallel
against the same database. Note that after retrying on the same build, subsequent runs pass
(`jogos_test.py` 8 PASS / 0 FAIL).
**Fix**: in the SDK's cloud-save layer, chain (do not overlap) its IndexedDB population/sync with Unity's initial
IDBFS mount and avoid triggering `PlayerPrefs.Save()` -> `syncfs` while an earlier `syncfs` is still in flight.
Until fixed, re-running `tools/jogos_test.py` once distinguishes this race from a deterministic integration failure.
