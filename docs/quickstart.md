# Quickstart · Integrate the Jogos SDK in 30 minutes

Pick one of the paths below; the shared contract is identical. Read
[`../.agents/skills/jogos-sdk-core/SKILL.md`](../.agents/skills/jogos-sdk-core/SKILL.md) first.
The main flow (ads / banner / ranking / cloud save / IAP dedupe) is in [`main-flow.md`](main-flow.md).

> **SDK integration is mandatory for every game published on the platform — serving ads is optional.**
> Every game must load the SDK and complete `init` → `loadingStart` → `loadingEnd`, including a free
> game that serves no ads. Before changing code, confirm with the user whether the game will serve
> ads (never guess); if no, skip the ad calls and leave `isAdService` off (not needed — it is linked to
> that initial ads confirmation), but the mandatory SDK integration and lifecycle still apply.
> **Already-published game (updates only):** skip this confirmation and keep the existing
> settings/ad behavior; do not change `save_game_settings` / `isAdService` unless the user explicitly
> asks.
> **Update exception — newly added ad integration:** if the updated build adds ad integration while
> the existing listing configuration has ad service disabled, explicitly ask the user whether to
> enable ad service — ask only, never decide on your own; leaving it off causes review rejection.

---

## 0. Find your project type

| Your project | Follow |
|---|---|
| Vanilla JS / Canvas / Phaser / Construct / GDevelop | [A. H5](#a-h5-games) |
| three.js / PlayCanvas / Babylon.js | [B. three.js](#b-threejs--webgl-engines) |
| Cocos Creator 3.x / 2.x | [C. Cocos](#c-cocos-creator) |
| Unity | [D. Unity WebGL](#d-unity-webgl) |

---

## A. H5 games

### A1. Load the SDK (page-first)

```html
<!-- index.html <head>, FIRST script before stylesheets and game scripts -->
<script src="shared/jogos-boot.js"></script>
```

`shared/jogos-boot.js` starts the `jogos-sdk-v1.js` download in the same tick (parallel with your
assets) and calls `init()` + `loadingStart()` on `DOMContentLoaded`.

Also include the repo bridge (recommended: handles lifecycle, pause, ads and saves):

```html
<script src="shared/jogos-bridge.js"></script>
```

### A2. Boot

```js
// With the page boot (shared/jogos-boot.js in <head>) + assets loaded in parallel
const bootPromise = JogosBridge.boot({ debug: true, savePrefix: 'mygame.' });
await loadAssets();                            // parallel with SDK download / init
const info = await bootPromise;
if (!info) return;
await JogosBridge.loadingEnd();                // required: when the player can act
```

```js
// Raw integration without the bridge (the page boot still does init + loadingStart on DOMContentLoaded)
await loadAssets();
const info = await window.JOGOS_SDK_BOOT_PROMISE;
await window.JOGOS_SDK.game.loadingEnd();      // required: first bundle + first scene loaded
```

Do not download or initialize the SDK from game code after the engine has booted: that makes the
loading funnel serial (engine first, SDK afterwards). Unity's `JogosSDK.Init` is not that bootstrap —
it only consumes the page-side promise and initializes the C# state.

### A3. Pause / resume

```js
JogosBridge.onPause(() => game.pause());
JogosBridge.onResume(() => game.resume());
// Or in your loop: if (!JogosBridge.isPaused) update(dt);
```

### A4. Ads

```js
const ok = await JogosBridge.showRewarded();   // grant only when true
await JogosBridge.showInterstitial();          // only on level end
```

### A5. Save + banner

```js
JogosBridge.save('progress', { level: 2 });
JogosBridge.showBanner(document.getElementById('banner-slot'));
```

Full runnable code: [`examples/h5-canvas/`](../examples/h5-canvas/).

---

## B. three.js / WebGL engines

Identical to A; only the render loop changes:

```js
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (!JogosBridge.isPaused) update(dt);   // freeze the time step while paused
  renderer.render(scene, camera);
}
```

Notes:

- `renderer.setPixelRatio(Math.min(devicePixelRatio, 2))`; do not force it to 1
- Short-circuit `pointerdown` during ads to avoid click-through
- Pause background music yourself in `JogosBridge.onPause` / `onResume` (`audioCtx.suspend()` / `audioCtx.resume()`); H5 / three.js has no global audio pause and BGM must not run under ads (short SFX are fine)

Full example: [`examples/threejs-demo/`](../examples/threejs-demo/).

---

## C. Cocos Creator

1. Copy `examples/cocos-demo/assets/scripts/jogos/` into your project
2. Page-first boot: copy `examples/cocos-demo/build-templates/web-mobile/` (`index.html` +
   `jogos-boot.js`) into your project's `build-templates/web-mobile/` (for Web Desktop previews, use
   `build-templates/web-desktop/` too). `<script src="jogos-boot.js"></script>` must be the first
   script in `<head>`, before any stylesheet.
3. First-scene script:

```ts
// The page boot (jogos-boot.js) already starts the SDK download and runs init + loadingStart on
// DOMContentLoaded; boot() only waits for those promises.
const bootPromise = JogosBridge.boot();
await this.loadAssets();          // runs in parallel with the SDK boot
const ok = await bootPromise;
if (!ok) return;
await JogosBridge.loadingEnd();   // required: when the player can act
```

4. Ads: `await JogosBridge.showRewarded()` (true only on `onfinished`)
5. Banner: drop `BannerUI.prefab` into the scene and set its size
6. Build Web Mobile and upload the whole zip

Full project: [`examples/cocos-demo/`](../examples/cocos-demo/) (Cocos Creator 3.8.7).

---

## D. Unity WebGL

> Recommended alongside the SDK: copy `examples/unity-demo/Assets/JogosOptimizer` into your project's
> `Assets/JogosOptimizer` to enable **`Tools -> WebGL Optimizer`** (ASTC 8×8 texture compression, Brotli/hash
> checks, optional audio optimization). Guide: [`webgl-optimizer.md`](webgl-optimizer.md)
> ([简体中文](webgl-optimizer.zh-CN.md)). Pure Editor tool — never ships in the WebGL build.

0. Build a clean WebGL player of the project first and fix any existing compile/link/template errors; only then integrate the SDK.
1. Open [`examples/unity-demo/`](../examples/unity-demo/) (Unity 2021.3) and press Play
2. Integration code lives in `Assets/Demo/IAA/Scripts/`:
   - `StartLoad.cs`: `JogosSDK.Init(ready, onError)` → load the gameplay scene (and keep playing without
     ads when init fails)
   - `CoinRushGame.cs`: `LoadingEnd` once the game is playable + rewarded/interstitial/banner/ranking/PlayerPrefs save
3. Page-first SDK load: add this line to **your own** `index.html` as the first script of `<head>`,
   before any stylesheet and before the Unity loader runs:

   ```html
   <script src="jogos-boot.js"></script>
   ```

   `jogos-boot.js` starts the `jogos-sdk-v1.js` download in the same tick (parallel with wasm/data),
   then on `DOMContentLoaded` calls `init('Unity')` + `loadingStart()` **while Unity is still
   loading**. The C# `JogosSDK.Init` consumes that promise (no second download) and performs the
   required C#-side initialization (singleton/modules, `SystemInfo`, `IsInitialized`/`IsEnabled`), so
   keep it in the first scene. How you inject it is up to you: a custom Unity template, a preprocessor,
   or a post-build step. `examples/unity-demo/Assets/WebGLTemplates/Jogos/` is only a reference example; do not force
   integrators to replace their existing template with it.
4. Business project: also put `Init` in the first scene, keep saves in `PlayerPrefs`, make sure third-party ad SDKs are compiled out in the Jogos build (platform macros are fine), and **do not** handle focus-loss pause yourself (the SDK does it)
5. Banner uses the `JogosBanner` component / `Resources/JogosBanner.prefab`, never the H5 API
6. Multi-platform build: switch with `window.JOGOS_ENABLED = false` before the boot script, or append
   `?jogos=0` / `?platform=<other>` to the page URL. Disabled builds do not load the Jogos SDK and skip
   the Jogos focus-loss pause logic.

Details: [`examples/unity-demo/DEMO.md`](../examples/unity-demo/DEMO.md).

---

## E. Using the official HTML5_Demo

The official docs ship an API button page (`HTML5_Demo.zip`) that is useful for **verifying the APIs are reachable**,
but is not a good integration template: it only calls `init` and buttons, with no lifecycle or pause handling.

```bash
# Unzip, serve it over any HTTP server, and place sdk/jogos-sdk-v1.js in a sibling sdk/ directory
python tools/serve.py --root <unzipped-dir>
```

---

## F. Verification

```bash
python tools/verify_integration.py <build-dir>   # static scan
python tools/jogos_test.py <build-dir>           # runtime: init / storage order / pause
```

`jogos_test.py` injects an observer before every page script, drives blur/focus itself and exits
non-zero on FAIL. Run it against a build directory, or pass a URL with `--root` when the page loads
shared files from a parent directory.

Then walk through [`acceptance.md`](acceptance.md) manually.

---

## G. Deployment

- Developer console → Upload game → choose SDK version/orientation → QA preview (manual online QA:
  `Preview with QATool` → Options Save → Side columns Save → Submit; first-submission walkthrough:
  [online-qa.md](online-qa.md))
- Before submitting, make sure "how the game saves progress" selects **the Jogos SDK data module**
  (otherwise cloud save is disabled)
- Ads are intentionally disabled in the QA preview environment; this is expected
- Bundle limits: first bundle PC ≤50MB / mobile ≤25MB; total PC ≤500MB / mobile ≤250MB;
  file count ≤5000 / ≤3000
