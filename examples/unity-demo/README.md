# Unity integration project (SDK source + playable IAA demo)

This project has two purposes:

1. Provide the **editable source of `Assets/_JogosSDK`** — copy that folder into a game project (no separate `.unitypackage` is required);
2. Provide a **playable IAA demo** (`Assets/Demo/IAA`) covering rewarded/interstitial/banner/ranking/cloud save.

- Unity version: **2021.3.35f1**
- Included: `Assets/_JogosSDK/` (SDK v1.4.1, see `JogosSDK/version.txt`) + `Assets/JogosOptimizer/` (build optimization editor tools)

Integrators copy `Assets/_JogosSDK/` into their game project's `Assets/` folder. **Do not ship this project as the game project itself.**

## Layout

```
examples/unity-demo/
├── Assets/
│   ├── WebGLTemplates/Jogos/                    # Reference example: page-first SDK preload + init
│   │   ├── index.html                           # Unity default template + jogos-boot.js (first in head)
│   │   └── TemplateData/
│   │       ├── jogos-boot.js                    # SDK download, init, loadingStart, platform switch
│   │       └── page-shell.js                    # Required mobile/browser behavior fixes
│   ├── Demo/IAA/                                # Playable IAA example (main demo, see DEMO.md)
│   │   ├── Scenes/Loading.unity                 # StartLoad: init + load the gameplay scene
│   │   ├── Scenes/Game.unity                    # Camera + CoinRush (UI built at runtime)
│   │   ├── Scripts/StartLoad.cs                 # Lifecycle entry point
│   │   ├── Scripts/CoinRushGame.cs              # Mini-game + ads/ranking/save/banner + loadingEnd
│   │   └── Editor/IaaDemoSceneBuilder.cs        # One-click scene rebuild
│   ├── _JogosSDK/
│   │   ├── JogosSDK/Scripts/JogosSDK.cs        # Entry (MonoBehaviour singleton)
│   │   ├── JogosSDK/Scripts/Modules/*.cs        # User/Game/Ad/Banner/Data/Payment/Friend
│   │   ├── JogosSDK/Scripts/Utils/*.cs          # Banner, pause window, tips, ad preview, JogosGamePlayable
│   │   ├── JogosSDK/Scripts/InputCheck.cs       # PC/mobile input type detection
│   │   ├── JogosSDK/Resources/*.prefab          # LostFocusWin / JogosTipsWin / JogosBanner
│   │   └── Plugins/jogos-sdk.unity.jslib        # JS glue for DllImport("__Internal")
│   └── JogosOptimizer/Editor/                   # Window/Jogos Optimizer: texture/model/audio/build optimization
├── Packages/
└── ProjectSettings/
```

## Main demo (IAA)

Entry scene `Assets/Demo/IAA/Scenes/Loading.unity`:

`Assets/WebGLTemplates/Jogos/TemplateData/jogos-boot.js` → starts the SDK download in `<head>`, then
`init` + `loadingStart` on `DOMContentLoaded` **while Unity is still loading** (parallel with the
`.wasm`/`.data` download) → `StartLoad` waits for init and loads the `Game` scene → `CoinRushGame`
reports `loadingEnd` when the game becomes playable.

Both the SDK download and the init start page-side on purpose: Unity does not run C# until the
wasm/data bundle is downloaded, compiled and the first scene is booted, so a C#-triggered download
would add a second serial wait at the end of the loading funnel.

The `WebGLTemplates/Jogos` folder is a **reference example**, not a required template. Integrators only
need to insert `<script src="jogos-boot.js"></script>` into their own `index.html` before the Unity
loader runs; a custom template, a preprocessor, or a post-build step are all valid ways to do it.
`TemplateData/jogos-boot.js` is the Unity variant (calls `init('Unity')`); do not use
`shared/jogos-boot.js` (H5 / three.js / Cocos). If you reuse this project's Player Settings, keep
`webGLTemplate: PROJECT:Jogos`; `APPLICATION:` resolves to Unity's built-in template directory and
fails with `Invalid WebGL template path`.

`Game.unity` is a playable 30-second coin-collection mini-game:

- Tap a coin for +10; the top-right **Watch Ad +100** button is a permanent rewarded entry
- Round-over panel: **Watch Ad +15s** revive, **Play Again**, plus leaderboard submit and interstitial
- Bottom `JogosBanner` component (320×50)
- Coin balance is stored in `PlayerPrefs` (the only key Unity cloud save syncs automatically)

The scene contains only Camera + EventSystem + `CoinRush`; all UI is created at runtime inside
`CoinRushGame`, so the SDK integration lines are easy to read.

- Details and ad snippets: [DEMO.md](DEMO.md)
- Rebuild scenes: menu `Jogos/Demo/Rebuild IAA Scenes`

## C# API quick reference (`JogosGames.Engine.SDK`)

Initialization and globals:

```csharp
JogosSDK.Init(
    () => { /* initialization finished */ },
    error => { /* failure reason: continue without ads */ });
JogosSDK.Init(() => { /* single-arg fallback: also invoked on failure, without a reason */ });
JogosSDK.SystemInfo;          // platform info (an empty object in the editor)
JogosSDK.IsInitialized;
JogosSDK.InitFailed;          // true after a failed init; InitError holds the reason
JogosSDK.IsRunInMobile;       // detected by InputCheck; JogosSDK.MouseOrTouch can override it
```

Prefer the two-argument overload so failures report a reason; check `JogosSDK.IsInitialized` before
SDK-driven UI.

| Module | Common methods |
|---|---|
| `JogosSDK.Game` | `HappyTime()` `GameplayPause()` `GameplayContinue()` `ShareGame(ShareInfo, Action<bool>)` `CommitAchievementData(name, progress, hidden, Action<bool>)` `OpenAchievementsDialog(Action<bool>)` `CommitRankingData(name, json, Action<bool>)` `OpenRankingDialog(name, Action<bool>)` `ExchangePrize(cdkey, ok, fail)` |
| `JogosSDK.Ad` | `RequestAd(JogosAdType, Action started, Action<string> error, Action finished)` `GetRewardAdCount(Action<int>)` `HasAdblock(Action<bool>)` |
| `JogosSDK.Banner` | `RegisterBanner(JogosBanner)` `UnregisterBanner` `RefreshBanners(bool update)` `HideAll()` `ShowAll()` |
| `JogosSDK.User` | `GetUser(Action<UserInfo>)` `GetUserToken(Action<string>)` `GetPublicKey(Action<string>)` |
| `JogosSDK.Data` | `SynchronizeToCloud()` |
| `JogosSDK.Goods` | `BuyOut` `BuyGoods` `GetOrderInfo` `GetOrderList` `SubscribeOrderPaid(..., autoDeliver: true)` `DeliverGoods` `OpenPaymentDialog(level, ...)` `GetUserGameItems` `AddGameItem` `SubtractGameItem` `SubscribeGameItemChange` |
| `JogosSDK.Friend` | `CheckIsMyFriends` `SendFirendRequset` (official spelling) `OpenChatDialog` `OpenInviteDialog` |

## Key facts (read before integrating)

1. **Init is synchronous in the editor**: in `Application.isEditor`, `JogosSDK.Init` sets
   `IsInitialized=true`, invokes the callback, and assigns `SystemInfo = new SystemInfo()` (all defaults).
   Game code must tolerate an empty `SystemInfo` in the editor.
2. **The SDK handles pause/resume itself**: when `JogosSettings.pauseGameLostFocus` is true,
   `OnApplicationFocus(false)` → `Time.timeScale=0` + `AudioListener.volume=0` + shows `LostFocusWin`;
   on resume it restores both and calls `Game.GameplayContinue()` / `Banner.RefreshBanners(true)`.
   **Do not pause again in your own scripts**, or you will fight the SDK over `timeScale`.
   The demo timer uses `Time.deltaTime`, so it freezes automatically during ads / focus loss.
3. **Page-first init: C# does not download or re-init the JS SDK** (V1.4.1):
   - `jogos-boot.js` runs as the first script in `index.html`, starts the `jogos-sdk-v1.js` request in
     the same tick (in parallel with the Unity `.wasm`/`.data` download), then on `DOMContentLoaded`
     calls `init('Unity')` and reports `loadingStart` — while the engine is still loading;
   - `JogosSDK.Init` consumes `window.JOGOS_SDK_INIT_PROMISE` (no second download or JS `init`) and sets
     up the C# singleton/modules, `SystemInfo`, `IsInitialized` and `IsEnabled`; it is still required
     even with page-first boot — removing it leaves the C# SDK unusable;
   - the reported loading time therefore covers wasm/data download, wasm compile and engine boot,
     instead of a second serial wait after the engine is up;
   - insert `<script src="jogos-boot.js"></script>` into your own `index.html` **before any
     stylesheet and before the Unity loader**; an adopted template, preprocessor or post-build step
     are equally valid. `Assets/WebGLTemplates/Jogos/` is a reference example only;
   - `JogosSDK.Init(callback, onError)` reports failures instead of hanging: a failed init (offline
     page, ad blocker, opened outside the platform) calls `onError`, the demo then loads the game
     anyway and hides the ad entries;
   - timeouts are bounded on every layer, because `init` has no failure path of its own when the
     embedding host never answers `@sdk/init`: script request 10 s, `init` 12 s, and a 15 s C#
     coroutine guard (`WaitForSecondsRealtime`) that fires `JSLibCallback_InitError` even if the
     callback is dropped;
   - the jslib keeps `init → loadingStart → loadingEnd` ordered internally, so a late `LoadingEnd`
     still produces a valid report, and `JogosSDK.LoadingEnd()` is a no-op when init failed;
   - funnel diagnostics: `window.JOGOS_BOOT = { sdkUrl, startedAt, sdkLoadedAt, initResolvedAt,
     loadingStartedAt, error }`, printed with `?jogos_debug=1`.

   Required order (mandatory lifecycle):

   ```text
   page boot: load SDK (head) -> init + loadingStart (DOMContentLoaded)  (parallel with wasm/data)
   C#:        start load -> game is playable -> loadingEnd
   ```

   Platform switch for multi-SDK builds:

   ```js
   window.JOGOS_ENABLED = false;  // set before jogos-boot.js
   // or append ?jogos=0 / ?platform=crazygames
   ```

   When disabled, the page does not load the Jogos SDK, the jslib uses a no-op stub, and C# skips
   the focus-loss pause logic. Other platform SDKs can therefore drive the same build.

   > Page-side `init('Unity')` is safe with the current SDK: cloud save is implemented by hooking
   > IndexedDB (`initIndexedDB(cache.db, cache.table, cache.keys)`) from the platform config, and
   > the old `Module/FS/IDBFS` arguments are unused dead code. The jslib still forwards them when a
   > legacy SDK is imported and those symbols exist, but never references a missing `FS`/`IDBFS`
   > (that used to throw a `ReferenceError` and block init).
4. **jslib loader rules**: `window.JOGOS_SDK_URL` wins when set; otherwise a `*.jogos*.com` host
   (matched on `hostname`, so a port suffix does not break it) loads
   `//www<root>/sdk/jogos-sdk-v1.js`, and every other host uses
   `https://sdk.jogosfans.com/jogos-sdk-v1.js` with one retry. A failed request is never cached, so
   a retry really downloads again.

5. **`Init` returns immediately on non-Editor, non-WebGL platforms** (no callback), so device/Standalone
   builds must not wait for it.

## Editing and distributing

1. Edit `Assets/_JogosSDK/` in Unity.
2. Keep incrementing `Assets/_JogosSDK/JogosSDK/version.txt` (currently `V1.4.1`).
3. Integrators copy `Assets/_JogosSDK/` into their game project's `Assets/` folder.

## TODO (Unity phase)

- [x] Reference WebGL template example: page-side `init` + `loadingStart` + platform switch
      (`Assets/WebGLTemplates/Jogos/`); integrators may inject `jogos-boot.js` into any template instead
- [ ] Loading page / performance HUD polish, `block-unity-net.js`
- [ ] Produce a publishable minimal WebGL example (`examples/unity-webgl/`)
- [x] Write `.agents/skills/jogos-unity-integration/SKILL.md`
