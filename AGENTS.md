# AGENTS.md

This repository is the **agent integration kit** for the Jogos SDK. Any agent working in this repo or
using its material must follow these rules.

## Before starting a task

1. Read `.agents/skills/jogos-sdk-core/SKILL.md` (contract, lifecycle, ads/save/banner rules).
2. Then read the engine-specific skill:
   - Vanilla H5 / Phaser / Construct → `jogos-h5-integration`
   - Cocos Creator 2.x/3.x → `jogos-cocos-integration`
   - three.js / PlayCanvas / Babylon → `jogos-threejs-integration`
   - Unity WebGL → `examples/unity-demo/README.md` + `DEMO.md` (dedicated skill pending)
3. For concrete code, read the matching project under `examples/`. Never invent APIs.
4. If the task is about **publishing to the store** (draft, build address, review status), read
   `.agents/skills/jogos-publish/SKILL.md` and `docs/publish-mcp.md`.

## Hard constraints

- **Do not invent APIs.** `.agents/skills/jogos-sdk-core/references/api.md` is the source of truth;
  never call anything the official docs do not describe.
- **Follow the recommended lifecycle, not a mandatory one.** `init` → `loadingStart` → first bundle/scene
  loaded → `loadingEnd`; skipping loading reports does not fail the integration.
- **Do not integrate third-party ad SDKs.** Only Jogos SDK ads are allowed; violations are rejected outright.
- **Never grant rewarded rewards in `onerror`.** Only `onfinished` means the ad was watched.
- **Do not call `synchronizeToCloud` frequently.** With a stable localStorage key the SDK mirrors saves automatically.
- **Do not debug over `file://`.** Use HTTP; `python tools/serve.py` is recommended.
- **If you report `loadingEnd`**, call it once the player can start playing (`Start`, first playable scene,
  or an equivalent game-ready point). No exact-frame requirement, but do not report before the game is playable.
- **For Unity WebGL, load the SDK script and call `init` from the page** by inserting
  `<script src="jogos-boot.js"></script>` into the integrator's own `index.html`, as the first script of
  `<head>` (before any stylesheet) and before the Unity loader downloads wasm/data. The C# `JogosSDK.Init`
  must only consume that promise: a download triggered from C# starts after wasm compile and engine boot,
  which turns the funnel into "Unity first, SDK second". Do not require integrators to adopt
  `Assets/WebGLTemplates/Jogos/` — that folder is only a reference example; a custom template,
  preprocessor, or post-build step is equally valid. Calling `loadingStart` from `StartLoad.Start()` misses
  the largest part of the loading time because C# does not run until the engine has booted.
- **Never let a failed init hang the loading screen.** Unity (and any engine where `init` gates the first
  scene) must pass an error callback / timeout and continue without ads: offline pages, ad blockers and
  games opened outside the platform all fail init, and the player must still get into the game. `init`
  can also stay pending forever when an embedded host never answers `@sdk/init`, so bound the script
  request, `init` and the engine callback each with a timeout.
- **Never invent `gameFileUrl` or `coverImage` when publishing.** Both must come from a real upload
  (`upload_game_package` / `upload_cover`); never put file bytes into tool arguments.
- **Check the game name before creating a game or renaming one.** Call `check_game_name` and continue
  only when it returns `available: true`; do this before uploading covers, the promo video or the
  package, and before `create_game`. Pass `gameId` only when the developer already owns the game. A
  changed name must be checked again, and a duplicate (`code: "DUPLICATE"`) is never something to work
  around: stop and ask the user for another name.
- **Always confirm the `isAiGame` value with the user before the first `create_game` or any first
  submission/creation of a game on the platform.** Ask explicitly whether the game is an AI game and
  set `isAiGame` from the user's answer (`1` = AI game; omit it for a regular game). Never assume the
  value, copy it from an example payload, or derive it from the project. `isAiGame` is developer-set
  and only a game type marker for platform categorization; creation is an external side effect, so do
  not call `create_game` until the user has confirmed.
- **Always confirm with the user whether the game integrates ads before the first `save_game_settings`
  (step 2) or any submission to the platform** — ask this together with the `isAiGame` confirmation
  above. Ask explicitly whether the game should enable ad
  service, and set `isAdService` in `save_game_settings` from the user's answer (`true` only when the
  build integrates the Jogos SDK and serves ads through it). Never assume the value, copy it from an
  example payload, or infer it solely from the build: a game can be published without SDK ad
  integration but then earns nothing, and only `isAdService: true` with real Jogos SDK ad integration
  makes the in-game ad APIs work. Do not call `save_game_settings` until the user has confirmed.
- **Never submit a new version while one is still in review.** Read `get_publish_status(gameId)` before
  `publish_game`: `versionStatus = 0` (or `pendingReview: true`) means stop and wait for approval or
  rejection, or withdraw the pending version in the developer console when it is still withdrawable.
  The MCP server has no withdraw tool yet — never invent one, and never retry `publish_game` on a
  version that is already in review.

## After changing code

1. Run `python tools/verify_integration.py <build-dir>`; it must PASS.
2. Run `python tools/jogos_test.py <build-dir>` for the runtime gates: init resolves with no save
   access before it, loading order (optional), and blur/focus pause/resume. It injects an observer,
   so no game code changes are needed; PASS must hold or each FAIL must be explained and confirmed.
3. Walk through the acceptance checklist: `docs/acceptance.md`.
4. For changes touching ads/save/pause, confirm in the browser console that there is no `Uncaught`,
   and that the SDK log shows `pause` / `continuePlay` (plus `loadingStart` / `loadingEnd` if you report loading).

## Repository conventions

- Skills live in `.agents/skills/<skill-name>/SKILL.md` (a cross-tool neutral path).
- Examples must run offline with `?mock=1` and default to the real SDK.
- Adding an engine: create `examples/<engine>-demo/` + `.agents/skills/jogos-<engine>-integration/`,
  and register it in the README support matrix.
- Never commit local artifacts such as `library/`, `temp/`, `build/`, `node_modules/`.
- The repository content must be **English only** (docs, comments, UI strings). The single exception is
  `README.zh-CN.md`, the Chinese translation of `README.md`.
- `README.md` and `README.zh-CN.md` must be updated in the same change, and both keep a language switch
  link on the first line (`**English** | [简体中文](README.zh-CN.md)`).
