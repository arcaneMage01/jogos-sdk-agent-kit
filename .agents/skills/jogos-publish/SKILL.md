---
name: jogos-publish
description: Publish a finished build to the Jogos store through the Jogos MCP server - create a draft, upload the zip and covers, clear the self-test gate, submit for review and read status. Use when the task mentions publishing/uploading/submitting a game to Jogos, creating a game entry, setting category/art/tags, uploading a package or cover, GAME_VERSION_QA_ERROR, online QA / QATool hand-off, an update that adds ad integration while ad service is disabled, or connecting the https://www.jogos.com/api/mcp endpoint. In-game SDK integration is covered by jogos-sdk-core.
---

# Publish a game through the Jogos MCP server

This skill covers **store publishing only**. For in-game SDK integration (ads, save, ranking, banner)
read `jogos-sdk-core` first; publishing assumes the build already passes
`tools/verify_integration.py` and `tools/jogos_test.py`.

Endpoint (production): `https://www.jogos.com/api/mcp`
Auth: OAuth 2.1 authorization code + PKCE, scopes `games:read` / `games:write` / `games:publish`.

Full reference, verified responses and limits: [`docs/publish-mcp.md`](../../../docs/publish-mcp.md).

## Tools

| Tool | Scope |
|---|---|
| `get_guidelines` / `list_catalog` / `check_game_name` / `whoami` / `get_user_info` | games:read |
| `list_games` / `get_game` / `get_publish_status` | games:read |
| `create_game` / `upload_cover` / `upload_video` / `save_game_settings` / `upload_game_package` / `save_version` | games:write |
| `publish_game` | games:publish |

## 0. Confirm ads with the user first, then check preconditions

**Before changing code or publishing, confirm with the user whether the game serves ads — never
guess.** Ask this together with `isAiGame` (whether the game is an AI game). SDK integration and the
lifecycle are mandatory for every published game, ads or not. `isAdService` is linked to that
initial ads confirmation: ads confirmed ⇒ it MUST be enabled (`true`); ads declined ⇒ it does not need to be
enabled. "No ads" only means no ad API calls, never skipping the SDK or `init` → `loadingStart` →
`loadingEnd`.

**Exception — already-published game updates:** when the user is only integrating or updating an
already-published game, skip the ads/`isAiGame` questions and do **not** change existing settings
(`save_game_settings`, `isAdService`, ...) unless the user explicitly asks. Reuse the existing game
settings and target; keep the current settings and ad behavior.

**Update exception — newly added ad integration (ask, never decide):** when updating an
already-published game, if the self-test / QA detection or your own inspection finds that the
updated build adds ad integration while the game's existing listing configuration has ad service
disabled, you MUST explicitly ask the user whether to enable ad service — ask only, do not decide
on your own, and do not change `isAdService` without the user's explicit confirmation. Leaving ad
service disabled when the build uses ads causes review rejection. This is the only exception to the
update rule above.

**Do not guess create vs update:** if it is unclear whether the user wants a new game or an update to
an existing game (for example, they only provide a zip or a project directory), ask the user first;
the answer decides whether `create_game` / `save_game_settings` apply or existing settings must stay
untouched.

Other optional modules do not need to be confirmed with the user one by one — most games leave them
disabled. Do not enable an optional module unless the game actually needs it: enable the
user-module option only when the game uses the item shop, friend relationships, or has its own game
server; when enabled, the game must integrate the
[Jogos user system](https://docs.jogos.com/guide/sdk/user.html). Otherwise leave it disabled.

- The build is a web build that already loads the Jogos SDK and passes the acceptance checks.
- You have the build as a **`.zip`** (default 500MB limit).
- You have covers: `jpg` / `jpeg` / `png`, ≤ 2MB each, **one landscape 1920×1080 plus one square
  800×800** (both required), generated with [`jogos-cover-art`](../jogos-cover-art/SKILL.md)
  (**JPG/JPEG recommended**) and compressed with `python tools/compress_covers.py`, and a promo
  **mp4 ≤ 50MB**.
- The self-test gate can be satisfied: retail settings saved on the console self-test page
  (`SAVE_SDK` too when the game serves ads; buy-out games also save the demo pair).

If any of these is missing, stop and ask. Never invent a `gameFileUrl` or a `coverImage` value.

The console flow is **two steps**: `create_game` writes step 1 (name, description, art, covers, video);
`save_game_settings` writes step 2 (platform, engine, version, progress, compression). Skipping step 2
blocks `publish_game`.

## 1. Connect once

```json
{ "mcpServers": { "jogos": { "url": "https://www.jogos.com/api/mcp" } } }
```

OAuth 2.1 (authorization code + PKCE S256) is discovered automatically: the protected-resource
metadata returns `authorization_servers: ["https://www.jogos.com/api"]` and the issuer metadata
matches. If the tool list is empty right after authorizing, the MCP session is still starting: wait
and retry.

## 2. Check the name, then read the rules and the ID tables

```text
check_game_name()  → MANDATORY before any upload; nothing else starts first
get_guidelines()   → naming rules, free-by-default, QA gate, status codes
list_catalog()     → categories / gameplays / graphics / arts / tags
```

The server only rejects a duplicate name at `create_game`, i.e. after covers, video and build are
already uploaded. So the name is checked first, always:

```jsonc
{ "gameName": "Coin Rush" }                    // new game
{ "gameName": "Coin Rush", "gameId": 10064 }   // existing game keeps its own name
```

```json
{ "gameName": "Coin Rush", "available": false, "code": "DUPLICATE", "message": "<localized>" }
```

- `available: false` (`DUPLICATE`): stop, upload nothing, ask the user for another English name and
  re-check until it is available.
- `available: true` (`OK`): available now only; `create_game` re-validates, and any changed spelling has
  to be checked again — keep the exact checked string.
- Branch on `available` / `code`, never on the localized `message`.
- Rule for the name itself: letters, digits, spaces, hyphens only, ≤ 255 characters.

ID fields, all from `list_catalog`:

| Field | Source array |
|---|---|
| `categoryId` | `categories` |
| `gamePlayId` | `gameplays` |
| `gameArtId` | `arts` |
| `graphicsDimensionId` | `graphics` |
| `tagIds` | `tags` |

Never invent IDs; the catalog is server-side and changes.

## 3. Upload covers and the promo video

Covers: **one landscape 1920×1080 + one square 800×800**, each ≤ 2MB, `jpg` / `jpeg` / `png`, landscape
first. Generate them with the [`jogos-cover-art`](../jogos-cover-art/SKILL.md) skill (**JPG/JPEG
recommended**) and compress them with `python tools/compress_covers.py <files-or-dir> -o <out-dir>`.
Without `gameId`, the tool returns a one-time upload URL:

```json
{ "uploadUrl": "<ticket>", "method": "POST", "field": "file", "expiresIn": 900,
  "limits": { "maxBytes": 2097152, "maxCount": 5, "types": ["jpg", "jpeg", "png"],
              "landscape": "1920x1080", "square": "800x800" } }
```

```bash
curl -X POST "<uploadUrl>" -F "file=@cover.jpg" -F "file=@square.png"
```

It returns the `coverImage` string to pass to `create_game`. Alternatively pass base64 images together
with a `gameId` and the server writes them to that draft directly.

`upload_video` mirrors it for the promo **mp4 ≤ 50MB** and returns the `gameVideoUrl` value together with
`status` and the `variants` the store player actually requests (`_494x276`, `_350x350`, ...). Wait for
`status: "ready"`; a `gameVideoUrl` whose variants 404 shows a black box in the player even though the
raw mp4 is fine.

Tickets are one-time and short-lived: request a new one instead of retrying an expired URL.

## 4. Create the draft (step 1)

```json
{
  "gameName": "Coin Rush",
  "description": "Collect coins, dodge bombs, beat the clock.",
  "gamePlay": "Arcade runner with coin pickups and bomb avoidance.",
  "faqs": [{ "question": "How do I play?", "answer": "Use the arrow keys to move." }],
  "categoryId": 88,
  "gamePlayId": 16,
  "gameArtId": 40,
  "graphicsDimensionId": 26,
  "coverImage": "<landscape>.jpg,<square>.jpg",
  "gameVideoUrl": "<from upload_video>.mp4",
  "tagIds": [11, 12],
  "genderCodes": ["other"],
  "gameMonentization": 1,
  "isAiGame": 1
}
```

- English names: letters, digits, spaces, hyphens only, ≤ 255 characters, and the name must already
  have returned `available: true` from `check_game_name` (§2).
- Created games default to free (`gameMonentization = 1`); buy-out uses `2` plus `deductionRatio`.
- `create_game` produces a draft (`versionStatus = -1`) and does not enter review.
- Platform / engine / version are **not** here — they belong to `save_game_settings` (step 2).
- **`isAiGame` is developer-set (`1` = AI game).** It is purely a game type marker for platform
  categorization and carries no other behavior. Ask the user which value to pass instead of copying
  the example. This applies to new games (`create_game`); an already-published update keeps its
  existing settings.

## 5. Save the settings (step 2)

```json
{ "gameId": 10064, "supportedPlatforms": ["Desktop", "Mobile", "Tablet"],
  "engineType": "Cocos", "version": "V1.0.0", "progressSetting": 1,
  "compressionType": "BROTLI", "cachePosition": "localStorage",
  "isAdService": true }
```

- `supportedPlatforms`: `Desktop` / `Mobile` / `Tablet`; `engineType`: `Unity` / `Cocos` / `HTML5` / `Flash`.
- `version`: `V1.0.1` format; over MCP use `V1.0.0`, the console bumps it at submission.
- Defaults: `compressionType = BROTLI`; `cachePosition` = `indexedDB` for Unity, `localStorage` for Cocos.
- `isAdService`: MUST follow the initial ads confirmation (ask together with `isAiGame`; never copy
  from the example or guess). Ads confirmed ⇒ it MUST be enabled (`true`); ads declined ⇒ it does not
  need to be enabled. SDK integration and lifecycle are mandatory either way; without ads the game is
  published as usual by MCP, makes no ad calls and earns nothing. For an already-published update,
  keep the existing value; do not change it unless the user explicitly asks — **except** when the
  updated build newly adds ad integration while ad service is disabled: then explicitly ask the user
  whether to enable ad service (ask only, never decide on your own; see §0 update exception).
- **Optional modules are off by default; only `isAdService` needs a user confirmation.** Do not ask
  the user to confirm the other optional modules one by one. Enable the user-module option only when
  the game actually uses the item shop, friend relationships or has its own game server; enabling it
  requires integrating the [Jogos user system](https://docs.jogos.com/guide/sdk/user.html). Otherwise
  leave it disabled.

## 6. Upload the build (chunked)

```json
{ "gameId": 10064, "fileName": "coin-rush.zip", "size": 15728640,
  "engineType": "Cocos", "supportedPlatforms": ["Desktop", "Mobile"] }
```

The tool returns `chunkSize` (4MB), `partUrl` and `completeUrl`: POST each slice to `partUrl`, then POST
`completeUrl`. Pass `engineType` / `supportedPlatforms` when step 2 has not been saved yet.

Never put file bytes into tool arguments. Then poll `get_game(gameId)` until `gameFileUrl` is no
longer the literal string `uploading`.

`errorCode` is misleadingly named: `"548"` means the package was processed **successfully**. Do not
abort on it; only other values indicate a real failure.

`save_version` is only for builds hosted elsewhere; skip it when you uploaded through the MCP ticket.

## 7. Clear the self-test gate

```text
get_publish_status(gameId).qa
→ { passed, standard, checks: [{ code, name, passed, how }], missing: [...] }
```

| Code | Required for |
|---|---|
| `SAVE_OPTION` | always |
| `SAVE_SDK` | retail games with ads enabled (integrating the Jogos SDK for ad revenue) |
| `SAVE_OPTION_DEMO` | buy-out only |
| `SAVE_SDK_DEMO` | buy-out only |

Read `qa.checks` as the authority; report the missing codes to the user and do not try to satisfy
them from the MCP side (`qa.checks[].how` tells the user exactly what to do).

**The final QA gate is manual in the browser — hand it off with the info card (required).** As soon
as `qa.checks` has a missing item — or `publish_game` answers `GAME_VERSION_QA_ERROR` — stop and
output the online-QA hand-off info card from [`jogos-online-qa`](../jogos-online-qa/SKILL.md) with
the direct link:

```text
https://developer.jogos.com/qa?gid={gid}&version=V1.0.0&project=reserveProject&tid={tid}
```

- `gid` = `gameId` from `get_game` / `list_games` / `create_game`; `tid` = `userId` from `whoami` /
  `get_user_info`. Never guess either value.
- The card tells the developer to click **Preview with QATool**, configure and save **Options**,
  complete and save **Side columns**, then click **Submit**.
- Full walkthrough with screenshots: [`docs/online-qa.md`](../../../docs/online-qa.md).
- Do not call `publish_game` again until the developer replies that QA is submitted; then re-read
  `get_publish_status` and continue §8.

**Update check — newly added ad integration:** if this is an update of an already-published game and
the self-test / QA detection (or your inspection of the build) shows the updated build requests ads
while the game's existing listing configuration has ad service disabled, stop and explicitly ask the
user whether to enable ad service — ask only, never decide on your own. Leaving it disabled causes
review rejection.

## 8. Submit

Before submitting, read the current state — this matters most for a game that was submitted before:

```text
get_publish_status(gameId) → versionStatus, pendingReview, refuseMessage, qa
```

| `versionStatus` | State | Action |
|---|---|---|
| `-1` | draft | submit (§7 must pass; manual online QA card already handed off) |
| `0` / `pendingReview: true` | in review | **stop**: never submit twice |
| `1` | approved | submit the new version after §7 |
| `2` | rejected | read `refuseMessage`, fix, then submit |

Inside "in review": a version that is still **withdrawable** (review not started) should be withdrawn
before resubmitting, but **the MCP server has no withdraw tool yet — that branch is pending**. Until it
exists, ask the user to withdraw in the developer console and poll `get_publish_status` until
`versionStatus` leaves `0`; if it is **not withdrawable** (ops already reviewing), wait for `1` or `2`.
No field reports withdrawability, so treat "unknown" as "not withdrawable".

```json
{ "gameId": 10064, "versionInfo": "V1.0.0" }
```

`publish_game` moves the version to **pending review** (`versionStatus = 0`); it never publishes
directly. `GAME_VERSION_QA_ERROR` means the gate in §7 is not satisfied — output the online-QA
hand-off card from §7 with the missing items and stop. The version number is bumped later in the
developer console, not here.

## 9. Verify and report

```text
get_publish_status(gameId)
```

- `versionStatus`: `-1` draft, `0` pending review, `1` approved, `2` rejected (read `refuseMessage`)
- `gameStatus`: `-1` not published, `1` delisted, `2` published
- Other values (for example `3`) are undocumented: check the console instead of guessing.

Tell the user: `gameId`, how far the flow got, where the build came from, what blocked submission
(if anything), and every assumption you made (build URL, cover names, `engineType`).

Do not poll in a tight loop; review is asynchronous.

## Hard rules

- **MUST confirm with the user whether the game serves ads — never guess.** Ask before changing code
  and before `save_game_settings`; `isAdService` is linked to that initial ads confirmation — ads confirmed ⇒
  must be enabled (`true`); ads declined ⇒ does not need to be enabled. SDK integration and the
  `init` → `loadingStart` → `loadingEnd` lifecycle are mandatory for every game whether or not ads are
  enabled; "no ads" never means "no SDK". For an already-published update only, skip the confirmation
  and keep the existing settings/ad behavior unless the user explicitly asks — except when the
  updated build newly adds ad integration while ad service is disabled: ask the user whether to
  enable ad service.
- **Update exception — newly added ad integration (ask, never decide).** When updating an
  already-published game, if the self-test / QA detection or the agent finds the build adds ad
  integration while the game's existing listing has ad service disabled, explicitly ask the user
  whether to enable ad service; do not enable or change `isAdService` on your own. Leaving it off
  causes review rejection.
- **Never cover or upload anything before `check_game_name` returns `available: true`.** A duplicate
  name is rejected only at `create_game`, after the assets are already uploaded.
- **Never call `publish_game` while the version is in review.** Read `get_publish_status` first;
  `versionStatus = 0` (or `pendingReview: true`) means wait for approval/rejection, or withdraw when the
  console allows it — there is no MCP withdraw tool yet.
- **Do not invent `gameFileUrl` or `coverImage`.** Both must come from an upload.
- **Do not push file bytes into tool arguments.** Use the ticket URL returned by the upload tools.
- **Do not retry `publish_game` on `GAME_VERSION_QA_ERROR`.** The fix is the console self-test.
- **Never stop silently at the online QA gate.** When `qa.checks` is missing or `publish_game` returns
  `GAME_VERSION_QA_ERROR`, output the hand-off info card + direct link
  `https://developer.jogos.com/qa?gid={gid}&version=V1.0.0&project=reserveProject&tid={tid}`
  (`gid` = game `gameId`; `tid` = `userId` from `whoami` / `get_user_info`; never guess). Steps:
  [`docs/online-qa.md`](../../../docs/online-qa.md), skill [`jogos-online-qa`](../jogos-online-qa/SKILL.md).
- **Do not mix `get_game` and `list_games` status fields.** They disagree for the same game; say which
  one you read.
- **Do not submit while `gameFileUrl == "uploading"`.**
- **Publishing is an external side effect.** Confirm the game and the target build with the user before
  `create_game`, every upload, `save_game_settings`, `save_version` and especially `publish_game`. For
  an already-published update, reuse the existing game/settings and do not change settings unless the
  user explicitly asks (except the newly added ad integration update exception above — ask the user
  whether to enable ad service).
- **Leave optional `save_game_settings` modules off by default; only `isAdService` is user-confirmed.**
  Never enable a module by guessing: the user-module option applies only when the game actually uses
  the item shop, friend relationships or a game-owned server, and enabling it requires integrating the
  [Jogos user system](https://docs.jogos.com/guide/sdk/user.html).
