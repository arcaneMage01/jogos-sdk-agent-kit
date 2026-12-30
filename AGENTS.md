# AGENTS.md

This repository is the **agent integration kit** for the Jogos SDK. Any agent working in this repo or
using its material must follow these rules.

## Before starting a task

1. **Confirm with the user whether the game serves ads — never guess.** SDK integration itself is
   mandatory for every published game (see constraints). Ask before changing code and before listing.
   **Exception:** for an already-published game that is only being integrated or updated, skip the
   setup questions and keep existing settings unless the user explicitly asks (see Hard constraints) —
   except when the updated build newly adds ad integration while ad service is disabled: ask the user
   whether to enable ad service (see the update exception in Hard constraints).
2. Read `.agents/skills/jogos-sdk-core/SKILL.md` (contract, lifecycle, ads/save/banner rules).
3. Then read the engine-specific skill:
   - Vanilla H5 / Phaser / Construct → `jogos-h5-integration`
   - Cocos Creator 2.x/3.x → `jogos-cocos-integration`
   - three.js / PlayCanvas / Babylon → `jogos-threejs-integration`
   - Unity WebGL → `.agents/skills/jogos-unity-integration/SKILL.md` + `examples/unity-demo/` docs
4. For concrete code, read the matching project under `examples/`. Never invent APIs.
5. If the task is about **publishing to the store** (draft, build address, review status), read
   `.agents/skills/jogos-publish/SKILL.md` and `docs/publish-mcp.md`. For the **manual online QA
   gate** (`qa.checks` missing, `GAME_VERSION_QA_ERROR`, `Preview with QATool`), read
   `.agents/skills/jogos-online-qa/SKILL.md` and `docs/online-qa.md`. For store cover art (generate
   or compress cover images), read `.agents/skills/jogos-cover-art/SKILL.md`.

## Hard constraints

- **SDK integration and the required lifecycle are mandatory for every game — only ad serving is
  optional.** Every published game must integrate the Jogos SDK and complete `init` → `loadingStart` →
  `loadingEnd`, including a free game that serves no ads. Never skip or condition SDK loading/lifecycle
  on ad serving.
- **The ads decision must come from the user — never guess (new integrations).** Ask before changing code and again before
  `save_game_settings`; `isAdService` is linked to that initial ads confirmation — ads confirmed: it must be
  enabled (`true`); ads declined: it does not need to be enabled. Call ad APIs only when ads are
  enabled. "No ads" never means "no SDK".
- **Already-published games (updates only):** when the user is only integrating the SDK into, or
  updating, a game that is already published, skip the setup confirmations (ads, `isAiGame`, ...) and
  do **not** change any existing platform settings (`save_game_settings`, `isAdService`, ...) unless
  the user explicitly asks. Keep the game's current settings and ad behavior; the mandatory SDK
  integration and `init` → `loadingStart` → `loadingEnd` lifecycle still apply. **Exception:** if the
  updated build newly adds ad integration while ad service is disabled, ask the user whether to
  enable ad service instead of deciding silently (see the next bullet).
- **Update exception — newly added ad integration (ask, never decide):** when updating an
  already-published game, if the self-test / QA detection or the agent finds that the updated build
  adds ad integration while the game's existing listing configuration has ad service disabled, you
  MUST explicitly ask the user whether to enable ad service — ask only, do not decide on your own,
  and do not change `isAdService` without the user's explicit confirmation. Leaving ad service
  disabled when the game uses ads causes review rejection.
- **Do not guess create vs update.** If it is unclear whether the user is creating a new game or
  updating an existing game (for example, the user only provides a zip or a project directory), do
  **not** guess — ask the user first; this decides whether the setup confirmations apply and whether
  existing settings must be kept.
- **Never stop silently at the online QA gate.** After the MCP flow reaches the manual QA gate
  (missing `qa.checks`, or `publish_game` returning `GAME_VERSION_QA_ERROR`), output the online-QA
  hand-off info card and the direct console link from `docs/online-qa.md`
  (`https://developer.jogos.com/qa?gid={gid}&version=V1.0.0&project=reserveProject&tid={tid}`, with
  `gid` = game `gameId` and `tid` = developer `userId` from `whoami` / `get_user_info`; never guess).
- **Confirm user-owned values before external side effects (new games or explicit changes).** Ask for
  `isAiGame`, the ads decision and the target game/build before `create_game`, uploads,
  `save_game_settings` and `publish_game`. For an already-published update, reuse the existing settings
  and target; do not re-ask or change settings unless the user explicitly requests it (except the
  newly added ad integration update exception above — ask the user whether to enable ad service).
  Follow
  `.agents/skills/jogos-publish/SKILL.md`: check the name first, never invent `gameFileUrl` /
  `coverImage` or put file bytes into tool arguments, and never submit while a version is in review.
- **Do not invent APIs.** `.agents/skills/jogos-sdk-core/references/api.md` is the source of truth;
  never call anything the official docs do not describe.
- **Do not integrate third-party ad SDKs.** Only Jogos SDK ads are allowed; violations are rejected outright.
- **Never grant rewarded rewards in `onerror`.** Only `onfinished` means the ad was watched.
- **Respect SDK rate limits and throttles** (ads, banners, cloud sync); details in `jogos-sdk-core`.
- **Never let a failed `init` hang the game.** Provide an error callback/timeout and continue without
  ads; offline pages, ad blockers and external hosts must still let the player play.
- **Follow the lifecycle and engine-specific integration flow in the skills.** Do not duplicate or
  guess platform quirks from this file; the core/engine skill and `examples/` are authoritative.

## After changing code

1. Run `python tools/verify_integration.py <build-dir>` and `python tools/jogos_test.py <build-dir>`;
   both must PASS, or every FAIL must be explained and confirmed.
2. Walk through the acceptance checklist: `docs/acceptance.md`.
3. For changes touching ads/save/pause, confirm in the browser console that there is no `Uncaught`.
4. Record the change in `docs/ChangeLogs/` (see Change log below).

## Change log

- Every change must be recorded in `docs/ChangeLogs/YYYY-MM-DD.md` — one file per date. If that day's
  file already exists, append a new entry to it.
- Each entry must state what changed (files/areas), why, and anything needed for handoff (verification
  commands run and results, known limitations, open items).
- Write the entry as part of the same change, before handing off.
- Keep the log in English, matching the rest of the repository.

## Repository conventions

- Skills live in `.agents/skills/<skill-name>/SKILL.md` (a cross-tool neutral path).
- Examples must run offline with `?mock=1` and default to the real SDK. Run them over HTTP
  (`python tools/serve.py`); never debug over `file://`.
- Adding an engine: create `examples/<engine>-demo/` + `.agents/skills/jogos-<engine>-integration/`,
  and register it in the README support matrix.
- Never commit local artifacts such as `library/`, `temp/`, `build/`, `node_modules/`.
- The repository content must be **English only** (docs, comments, UI strings). The single exception is
  `README.zh-CN.md`, the Chinese translation of `README.md`.
- `README.md` and `README.zh-CN.md` must be updated in the same change, and both keep a language switch
  link on the first line (`**English** | [简体中文](README.zh-CN.md)`).
