---
name: jogos-h5-integration
description: Integrate the Jogos SDK into vanilla H5 / Canvas / Phaser / Construct / GDevelop games (anything that is neither Unity nor Cocos). Use when the task involves loading jogos-sdk-v1.js from index.html, adding platform ads / cloud save / banners to an HTML5 game, or debugging H5 loading and pause behavior. Cocos uses jogos-cocos-integration; three.js uses jogos-threejs-integration.
---

# Integrate Jogos SDK into H5 games

> **SDK integration and the lifecycle are mandatory for every published game — only ad serving is
> optional.** Before changing code, confirm with the user whether the game serves ads (never guess).
> `isAdService` is linked to that initial ads confirmation: ads confirmed ⇒ MUST be enabled (`true`); ads
> declined ⇒ does not need to be enabled, but still load the SDK and run `init` → `loadingStart` →
> `loadingEnd`.
> **Already-published game (updates only):** skip this confirmation and keep the existing settings
> and ad behavior unless the user explicitly asks to change them.

Read `jogos-sdk-core` first (lifecycle, ad semantics, save rules). This file only covers H5 specifics.

## Recommended: page-first boot + shared bridge

`shared/jogos-boot.js` starts the SDK download in `<head>` and runs `init` + `loadingStart` on
`DOMContentLoaded`, in parallel with your game assets. `shared/jogos-bridge.js` then handles:
singleton reuse, lifecycle, blur/focus pause, ad in-flight lock and throttling, banner containers,
localStorage saves and `?mock=1` offline mode.

```html
<head>
  <!-- FIRST script in <head>, before stylesheets and game scripts -->
  <script src="shared/jogos-boot.js"></script>
</head>
<body>
  ...
  <script src="shared/jogos-bridge.js"></script>
  <script src="./game.js"></script>
</body>
```

```js
// game.js — start the SDK boot reference and load assets in parallel
(async () => {
  const bootPromise = JogosBridge.boot({ debug: true, savePrefix: 'mygame.' });

  await loadMyAssets();                 // your own assets, in parallel with SDK download/init

  const info = await bootPromise;       // init + loadingStart already ran page-side
  if (!info) return;                    // boot already falls back to mock when needed

  await JogosBridge.loadingEnd();       // required: after the game is truly playable

  JogosBridge.showBanner(document.getElementById('banner-slot'));
  startGame();
})();
```

Do **not** download or initialize the SDK from game code after the engine has booted; that makes the
loading funnel serial. If you cannot include `jogos-boot.js`, at minimum start the script request from
`index.html` and call `init()` + `loadingStart()` inside
`document.addEventListener('DOMContentLoaded', ...)`.

Freeze game logic with `JogosBridge.isPaused` (the bridge sets it on blur and during ads):

```js
function loop(ts) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (ts - last) / 1000); last = ts;
  if (!JogosBridge.isPaused) update(dt);
  render();
}
```

If your engine has its own clock (`scene.pause()` in Phaser, pause events in Construct), hook it with callbacks:

```js
JogosBridge.onPause(() => game.pause());
JogosBridge.onResume(() => game.resume());
```

H5 has **no global pause for sound** (Cocos gets it from `cc.game.pause()`), and the bridge does not
touch your audio. Pause the **background music** yourself in `onPause` / `onResume` so it does not keep
playing under the ad audio; short SFX can be ignored:

```js
JogosBridge.onPause(() => { audioCtx.suspend(); });   // or bgmAudio.pause()
JogosBridge.onResume(() => { audioCtx.resume(); });   // or bgmAudio.play()
```

Some browsers **do not dispatch `window.blur` when switching tabs**, so blur/focus alone is not enough:
also listen to `document.visibilitychange` (pause on hidden, resume on visible).
`shared/jogos-bridge.js` already includes this fallback.

Platform ads also play **without firing `window.blur`**, so the ad callbacks themselves must drive
pause and resume (the same fallback `examples/cocos-demo/.../JogosSDK.ts` wraps around `requestAd`):
pause/mute before requesting, re-pause in `onstarted`, resume only in `onfinished` / `onerror`, and
ignore `focus` / `visibilitychange` resume events while an ad is in flight.
`shared/jogos-bridge.js` already does this.

## Manual integration without the bridge

You must implement init / pause-resume / ads yourself (all games also require the mandatory loading lifecycle).
Still keep the SDK download page-first: do **not** download the SDK from game code after the game starts.

```html
<!-- index.html <head>, before stylesheets and game scripts (starts the SDK download now) -->
<script src="shared/jogos-boot.js"></script>
```

```js
// 1. The page boot starts the download in <head> and calls init + loadingStart on DOMContentLoaded.
//    Game code only consumes window.JOGOS_SDK_BOOT_PROMISE, or if you write the boot yourself:
//    document.addEventListener('DOMContentLoaded', async () => {
//      await window.JOGOS_SDK.init();                  // init only once
//      await window.JOGOS_SDK.game.loadingStart();     // required: right after init
//    });

// 2. Load assets in parallel with the page boot, then await the boot promise
await loadAssets();
const info = await window.JOGOS_SDK_BOOT_PROMISE;
await window.JOGOS_SDK.game.loadingEnd();             // required: when playable

// 3. Pause/resume (always paired)
let paused = false;
window.addEventListener('blur', () => {
  if (paused || !gameReady) return;
  paused = true; JOGOS_SDK.game.pause(); game.pause(); muteAll(); showPauseOverlay();
});
window.addEventListener('focus', () => {
  if (!paused) return;
  paused = false; JOGOS_SDK.game.continuePlay(); game.resume(); unmuteAll(); hidePauseOverlay();
});

// 4. Rewarded ad — ads do not fire window blur, so pause/resume is driven by the ad callbacks
let adInFlight = false;
function showRewarded() {
  return new Promise((resolve) => {
    let done = false;
    const pauseForAd = () => {
      paused = true; muteAll(); JOGOS_SDK.game.pause(); game.pause(); showPauseOverlay();
    };
    const finish = (ok) => {
      if (done) return; done = true; adInFlight = false;
      paused = false; unmuteAll(); JOGOS_SDK.game.continuePlay(); game.resume(); hidePauseOverlay();
      resolve(ok);
    };
    adInFlight = true;
    pauseForAd();
    JOGOS_SDK.ad.requestAd('rewarded', {
      onstarted: () => { if (!paused) pauseForAd(); },
      onfinished: () => finish(true),
      onerror: () => finish(false),
    });
  });
}
// In the focus / visibilitychange handlers: `if (adInFlight) return;` — the ad callback owns resume.
```

## Required in index.html

```html
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<style>
  html, body { margin: 0; height: 100%; overflow: hidden; overscroll-behavior: none; }
  body { -webkit-user-select: none; user-select: none; }
  canvas { display: block; touch-action: none; }
</style>
```

```js
window.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
});
document.addEventListener('contextmenu', (e) => e.preventDefault());
```

## Saves

```js
JogosBridge.save('progress', { level: 3, coins: 120 });
const p = JogosBridge.load('progress', { level: 1, coins: 0 });
```

- Store only essential progress; keep a fixed, game-prefixed key.
- Do not build an upload queue; the SDK hooks `localStorage`.
- Call `JogosBridge.syncToCloud()` only for forced checkpoints (≤1 per minute).

## Banner

> Applies only to vanilla H5 / three.js / Phaser / Construct — **not Cocos, not Unity**.
> Cocos uses `JogosBannerUI` + `BannerUI.prefab`; Unity uses the `JogosBanner` prefab/component.

```html
<div id="banner-slot" style="width:300px;height:250px"></div>
```

```js
JogosBridge.showBanner(document.getElementById('banner-slot'));
// when leaving the screen / hiding it
JogosBridge.hideBanner();
```

- Allowed sizes: 728×90 / 300×250 / 320×50 / 468×60 / 320×100.
- A web-layer banner does not follow the canvas; **re-sync the position after resize / orientation change**.
  `JogosBridge.showBanner` recomputes from the container's `getBoundingClientRect` and applies a 60 s throttle.
- Desktop may use a sidebar; mobile usually hides it or switches to 320×50 to avoid covering controls.

## Self-check

```bash
python tools/serve.py                       # start the server
# open http://127.0.0.1:8080/examples/h5-canvas/
# offline / no CDN: .../examples/h5-canvas/?mock=1

python tools/jogos_test.py examples/h5-canvas --root .   # automated runtime gates
```

- [ ] `init` resolves and no localStorage access happens before it
- [ ] `jogos-sdk-v1.js` is requested from `<head>` and `init` + `loadingStart` run on
      `DOMContentLoaded` (parallel with the game assets, not after the game has booted)
- [ ] After reload, required `loadingStart` / `loadingEnd` each appear once
- [ ] Switching tabs shows the overlay and freezes the game; switching back resumes
- [ ] Rewards are granted only after the rewarded ad finishes; cancel/failure grants nothing
- [ ] Repeated ad clicks do not stack dialogs
- [ ] The banner appears at the container position and covers no buttons
- [ ] Saves survive a reload
- [ ] Console has no `Uncaught`

## Reference implementations

- Playable example: `examples/h5-canvas/` (`index.html` + `game.js`)
- Bridge: `shared/jogos-bridge.js`
- Official minimal demo (API button page): see "Official HTML5 Demo" in `docs/quickstart.md`
