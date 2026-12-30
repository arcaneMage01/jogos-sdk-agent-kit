# Publishing a game through the Jogos MCP server

The SDK kit gets a game **running** on the platform SDK. This document covers the other half:
**getting the build onto the store** through the Jogos MCP server.

> **The MCP server is the publishing channel only — it does not teach or perform Jogos SDK
> integration.** Before connecting, uploading or calling any publish tool, follow this repository
> from its entry point: [`AGENTS.md`](../AGENTS.md) (agent routing) or [`README.md`](../README.md)
> (developer overview). Never infer SDK integration rules from MCP tool descriptions. The publish
> contract below assumes the integration flow has already been completed.

> **Prerequisites:** every game published on the platform must integrate the Jogos SDK and complete the
> required lifecycle (`init` → `loadingStart` → `loadingEnd`), including a free game that serves no ads.
> Whether the game serves ads **must be confirmed with the user** before changing code and before
> `save_game_settings` — never guess. `isAdService` is linked to that initial ads confirmation: ads confirmed
> ⇒ it must be enabled (`true`); ads declined ⇒ it does not need to be enabled.
> **Already-published game (updates only):** skip those setup confirmations and keep the existing
> settings (`save_game_settings`, `isAdService`, ...) unless the user explicitly asks to change them.
> **Update exception — newly added ad integration:** if the updated build adds ad integration while
> the existing listing configuration has ad service disabled, explicitly ask the user whether to
> enable ad service — ask only, never decide on your own; leaving it off causes review rejection.
> **Do not guess create vs update:** if it is unclear whether the user wants a new game or an update
> (for example, they only provide a zip or a project directory), ask the user first; the answer decides
> whether `create_game` / `save_game_settings` apply or existing settings must stay untouched.

The MCP server wraps the developer console workflow end to end:
create a draft → upload build + covers → pass the self-test gate → submit for review.

> Production endpoint: `https://www.jogos.com/api/mcp`

---

## 1. Connect

The server speaks **Streamable HTTP** and requires **OAuth 2.1** (authorization code + PKCE S256,
public client, dynamic client registration).

```json
{
  "mcpServers": {
    "jogos": {
      "url": "https://www.jogos.com/api/mcp"
    }
  }
}
```

| Client | How |
|---|---|
| Claude Code | `claude mcp add --transport http --scope user jogos https://www.jogos.com/api/mcp` then `/mcp` → Authenticate |
| Trae / Cursor / VS Code | add the JSON above, then click Authorize in the MCP panel |
| Raw HTTP | `POST` JSON-RPC with `Authorization: Bearer <access_token>` |

Scopes: `games:read`, `games:write`, `games:publish`.

### Discovery endpoints (verified)

| URL | Status |
|---|---|
| `https://www.jogos.com/.well-known/oauth-protected-resource` | 200 JSON |
| `https://www.jogos.com/.well-known/oauth-protected-resource/api/mcp` | 200 JSON (also returned in `WWW-Authenticate` as `resource_metadata`) |
| `https://www.jogos.com/.well-known/oauth-authorization-server` | 200 JSON |
| `https://www.jogos.com/.well-known/oauth-authorization-server/api` | 200 JSON (RFC 8414 path-inserted issuer metadata) |
| `https://www.jogos.com/api/mcp/oauth/authorize` | 200 login page |
| `https://www.jogos.com/api/mcp/oauth/token` | token endpoint |
| `https://www.jogos.com/api/mcp/oauth/register` | dynamic client registration (POST) |

The protected-resource metadata returns `authorization_servers: ["https://www.jogos.com/api"]` and
the authorization-server metadata returns the matching `issuer: "https://www.jogos.com/api"`. Standard
OAuth discovery works as-is.

---

## 2. Tools

| Tool | Scope | Purpose |
|---|---|---|
| `get_guidelines` | games:read | Platform rules for creation/publishing (the only built-in prose) |
| `list_catalog` | games:read | Category / gameplay / graphics / art / tag IDs |
| `whoami` / `get_user_info` | games:read | Which developer account the token belongs to (`userId`, `account`); `userId` is the `tid` in the online QA link |
| `check_game_name` | games:read | **Run before anything else**: is the English game name still available |
| `list_games` | games:read | List games of the signed-in developer (`page`, `size`, `gameName`) |
| `get_game` | games:read | Latest version summary of one game |
| `get_publish_status` | games:read | Review/listing status **plus the self-test gate (`qa`)** |
| `create_game` | games:write | Create a **free** draft game (does not enter review) |
| `upload_cover` | games:write | Upload covers (base64) or return a one-time upload URL |
| `upload_video` | games:write | Upload the promo mp4 (base64) or return a one-time upload URL |
| `save_game_settings` | games:write | Step 2: platform / engine / version / progress / compression |
| `upload_game_package` | games:write | Request a **chunked** upload for a `.zip` build |
| `save_version` | games:write | Write an already-hosted build URL onto the latest version |
| `publish_game` | games:publish | Submit the latest version into the existing review flow |

`create_game` required fields: `gameName`, `description`, `gamePlay`, `faqs`, `categoryId`,
`gamePlayId`, `gameArtId`, `graphicsDimensionId`, `coverImage`, `gameVideoUrl`, `tagIds`.
Optional: `genderCodes`, `gameMonentization`, `deductionRatio`, `isAiGame`.

`isAiGame` is developer-set (`1` = AI game): purely a game type marker for platform categorization,
it carries no other behavior. Ask the user which value to pass instead of assuming. This applies to
new games (`create_game`); an already-published update keeps its existing settings.

Rules enforced by the server:

- English game names may only contain letters, digits, spaces and hyphens, up to 255 characters.
- **A name must pass `check_game_name` before it is used** (see §2.1).
- Games created over MCP default to free (`gameMonentization = 1`); buy-out uses `2` plus `deductionRatio`.
- **Version numbers are set in `save_game_settings`.** Always pass `"V1.0.0"` (format `V1.0.1`); MCP only
  prepares the draft. The real version bump happens in the developer console at submission time.
- `create_game` is **step 1 only**: it creates a draft and never enters review. Platform/engine/version
  are written in **step 2** by `save_game_settings`.
- `publish_game` does **not** put the game live; it only enters review.
- Never put file bytes into tool arguments — the upload tools return a URL and the bytes are POSTed there.

### 2.1 Check the game name first (mandatory)

A duplicate name is only rejected at `create_game`, which is **after** the covers, the promo video and
the build have already been uploaded. So the name must be checked first, every time:

```jsonc
{ "gameName": "Coin Rush" }                      // new game
{ "gameName": "Coin Rush", "gameId": 10064 }     // renaming an existing game: exclude itself
```

```json
{ "gameName": "Coin Rush", "available": false, "code": "DUPLICATE", "message": "..." }
```

- `available: false` (`code: DUPLICATE`): **stop**. Do not prepare or upload any asset. Ask the user
  for another name and check again until it is available.
- `available: true` (`code: OK`): available right now only. `create_game` validates again at submit
  time, and any changed spelling must be checked again — keep the exact string that was checked.
- `gameId` excludes that game from the duplicate check, so an existing game can keep its own name;
  omit it when creating. There is still no rename tool (§7) — renaming stays in the console.
- `message` is localized prose: branch on `available` / `code` only.

If a client's tool list does not show `check_game_name`, refresh the MCP connection — do not skip the
check and do not guess.

---

## 3. Happy path

```text
confirm ads with the user (new games) → never guess; isAdService linked (true if ads, not enabled if no ads); SDK integration mandatory
get_guidelines            → read the rules once
whoami / get_user_info    → tid (userId) for the online QA link
list_catalog              → resolve the five ID fields
check_game_name           → must be available before any upload or draft
upload_cover              → landscape 1920x1080 + square 800x800 → coverImage string
upload_video              → promo mp4 (≤50MB) → gameVideoUrl string (status must be "ready")
create_game               → step 1 draft (free, no review); isAiGame is developer-set
save_game_settings        → step 2 platform / engine / version / progress
upload_game_package       → chunked upload: partUrl × N → completeUrl
get_game                  → wait until gameFileUrl is a real path and errorCode = 548
get_publish_status        → qa.checks must all pass; if not, stop and output the online QA card (docs/online-qa.md)
publish_game              → submit for review (only after the manual online QA is submitted)
get_publish_status        → poll until approved / rejected
```

For an already-published game that is only being updated, skip the `create_game` step and the
ads/`isAiGame` confirmations; do not change existing settings (`save_game_settings`, `isAdService`,
...) unless the user explicitly asks. Upload the new build and reuse the existing configuration.
**Exception:** if the update newly adds ad integration while ad service is disabled, explicitly ask
the user whether to enable ad service before changing it (see §3.3 and §4).

The build must already integrate the Jogos SDK and complete the required lifecycle
(`init` → `loadingStart` → `loadingEnd`), whether or not the game serves ads. The console flow is
**two steps**: `create_game` only writes step 1 (name, description, art, covers, video);
platform/engine/version belong to step 2 (`save_game_settings`). Skipping step 2 leaves
`publish_game` blocked.

`save_version` only exists for builds already hosted elsewhere: if you upload through
`upload_game_package`, the server records the file itself and you can skip it.

### 3.1 Upload covers and the promo video

`upload_cover` must receive **both** a landscape `1920x1080` and a square `800x800` image; each
≤ 2MB, `jpg` / `jpeg` / `png` only, order is landscape first, then square. Generate them with the
[`jogos-cover-art` skill](../.agents/skills/jogos-cover-art/SKILL.md) (**JPG/JPEG recommended**) and
compress them with `python tools/compress_covers.py <files-or-dir> -o <out-dir>`. The optional 9:16
portrait (1080×1920) is not part of `upload_cover`.

```jsonc
// A. Direct: base64 payloads, saved immediately, returns the coverImage string
{ "gameId": 10064, "images": [{ "fileName": "cover.jpg", "dataBase64": "..." }] }

// B. Ticket: no gameId → returns a one-time upload URL, then create_game gets the coverImage value
{}
```

Ticket response (verified):

```json
{
  "uploadUrl": "https://www.jogos.com/api/mcp/upload/ticket/<token>",
  "method": "POST",
  "field": "file",
  "contentType": "multipart/form-data",
  "kind": "cover",
  "expiresIn": 900,
  "limits": {
    "maxBytes": 2097152,
    "maxCount": 5,
    "types": ["jpg", "jpeg", "png"],
    "landscape": "1920x1080",
    "square": "800x800"
  },
  "message": "..."
}
```

`upload_video` mirrors it: mp4 only, ≤ 50MB, returns `gameVideoUrl` (or a ticket when no `dataBase64`
is passed). Prefer the ticket URL for large files.

The server transcodes the mp4 into the sizes the store player actually plays, and reports them in the
same response:

```json
{
  "gameVideoUrl": "<id>.mp4",
  "status": "ready",
  "variants": {
    "494x276": "<id>_494x276.mp4", "364x208": "<id>_364x208.mp4",
    "250x140": "<id>_250x140.mp4", "204x114": "<id>_204x114.mp4",
    "350x350": "<id>_350x350.mp4", "222x222": "<id>_222x222.mp4"
  }
}
```

Treat `status` as the gate: `ready` means the player can play the video. `processing` means polling
`get_game` until `gameVideo.status` flips; `failed` means re-upload. The raw `<id>.mp4` alone is **not**
enough — the player requests a `variants` file and shows a black box when it 404s.

### 3.2 Upload the build (chunked)

```json
{ "gameId": 10064, "fileName": "coin-rush.zip", "size": 15728640,
  "engineType": "Cocos", "supportedPlatforms": ["Desktop", "Mobile"] }
```

The tool returns `chunkSize` (4MB), `partUrl` and `completeUrl`. Upload **each slice** of the zip to
`partUrl` (part index in the query/body as returned), then POST `completeUrl`.

- Upload a **`.zip`** only.
- The per-package limit matches the console `ZIP_FILE_SIZE_LIMIT`, default **500MB**.
- Pass `engineType` and `supportedPlatforms` when settings were not saved yet (step 2 skipped).
- While the server processes the archive, `get_game().gameFileUrl` returns the literal string
  `uploading`. Poll until it becomes a real path, then run the self-test.
- **`errorCode` is misleadingly named.** `"548"` means the package was processed **successfully**;
  do not treat it as a failure. Any other value is a real problem. Newer builds also return
  `errorCodeText` with a human-readable explanation of the current code.

### 3.3 Save the settings (step 2)

```json
{ "gameId": 10064, "supportedPlatforms": ["Desktop", "Mobile", "Tablet"],
  "engineType": "Cocos", "version": "V1.0.0", "progressSetting": 1,
  "compressionType": "BROTLI", "cachePosition": "localStorage",
  "isAdService": true }
```

- `supportedPlatforms`: `Desktop` / `Mobile` / `Tablet`.
- `engineType`: `Unity` / `Cocos` / `HTML5` / `Flash`.
- `version`: `V1.0.1` format. Over MCP use `V1.0.0`; the console bumps it at submission.
- Defaults: `compressionType = BROTLI`; `cachePosition` = `indexedDB` for Unity, `localStorage` for Cocos.
- `isAdService`: linked to the initial ads confirmation (never guess; ask together with `isAiGame`).
  If the user confirmed ads, it MUST be enabled (`true`); if the user declined ads, it does not need to
  be enabled. The mandatory SDK integration and `init` → `loadingStart` → `loadingEnd` lifecycle still
  apply either way. For an already-published update, keep the existing value; do not change it unless
  the user explicitly asks. **Update exception:** if the updated build newly adds ad integration while
  ad service is disabled, explicitly ask the user whether to enable ad service — ask only, never
  decide on your own; leaving it off causes review rejection.
- **Optional modules are off by default; only `isAdService` needs a user confirmation.** Do not ask
  the user to confirm the other optional modules one by one. Enable the user-module option only when
  the game actually uses the item shop, friend relationships or has its own game server; enabling it
  requires integrating the [Jogos user system](https://docs.jogos.com/guide/sdk/user.html). Otherwise
  leave it disabled.

### Ads and revenue

Every game published over MCP must integrate the Jogos SDK and the required lifecycle; a game that
serves no ads still runs, but it earns nothing. Whether the game serves ads **must be confirmed with
the user** — never guessed. For an already-published game that is only being updated, keep the
existing `isAdService` setting and ad behavior; do not ask or change it unless the user explicitly asks.
**Update exception:** if the updated build adds ad integration while the existing listing has ad
service disabled, explicitly ask the user whether to enable ad service — ask only, never decide on
your own; leaving it off causes review rejection.

To earn from ads, all conditions are required:

1. the user confirmed the game serves ads;
2. the build integrates the Jogos SDK and serves ads through it;
3. `save_game_settings` is called with `"isAdService": true`.

Only then do the in-game ad APIs work. When the user says no ads, keep the mandatory SDK integration,
make no ad calls and do not enable `isAdService` (no need to pass `true`).

Example `create_game` payload (IDs from `list_catalog`; the catalog changes, always read it live):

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

`coverImage` is **not a URL**: it is a comma-separated list of uploaded image file names, exactly as
returned by `list_games` or by `upload_cover` (for example `ee5619a97862.jpg,51ddafa0734d.jpg`).

The example above passes `"isAiGame": 1`, a pure game type marker for platform categorization; omit
it for a regular game.

---

## 4. Self-test gate

`publish_game` fails with `GAME_VERSION_QA_ERROR` until every check in
`get_publish_status().qa.checks` passes. Example `qa` from a fresh draft:

```json
{
  "passed": false,
  "standard": "AI games (isAiGame=1) or Flash only need SAVE_OPTION; no SDK self-test required.",
  "checks": [
    { "code": "SAVE_OPTION", "name": "retail settings", "passed": false,
      "how": "Open the self-test page of this game in the console and save the retail settings." }
  ],
  "missing": ["SAVE_OPTION retail settings"]
}
```

| Code | Required for | Meaning |
|---|---|---|
| `SAVE_OPTION` | always | Retail settings saved on the console self-test page |
| `SAVE_SDK` | retail games with ads enabled (integrating the Jogos SDK for ad revenue) | SDK self-test data saved for the current version |
| `SAVE_OPTION_DEMO` | buy-out (`gameMonentization = 2`) | Demo settings saved |
| `SAVE_SDK_DEMO` | buy-out | Demo SDK self-test data saved |

Read `code` and `passed` only. Text fields (`standard`, `name`, `how`, `versionStatusText`,
`gameStatusText`) are localized by the server, so never branch on the strings.

Key-pad configuration is **not** a submission condition. Over MCP the version written by
`save_game_settings` is `V1.0.0`. The version number is bumped in the developer console when the game
is submitted, so do not try to pass a higher version through MCP.

**Update exception — newly added ad integration:** for a game update, if the self-test / QA detection
or the agent finds the updated build adds ad integration while the game's existing listing
configuration has ad service disabled, explicitly ask the user whether to enable ad service — ask
only, never decide on your own, and do not change `isAdService` without the user's explicit
confirmation. Leaving ad service disabled when the build uses ads causes review rejection.

### 4.1 Online QA is manual — hand off the info card (required)

The self-test gate is a **manual browser step** (online QA in the developer portal); the MCP server
cannot perform it. As soon as `qa.checks` has a missing item — or `publish_game` answers
`GAME_VERSION_QA_ERROR` — the agent **must stop and output the hand-off info card** with the direct
QA link, then wait for the developer to finish. Do not retry `publish_game` and do not report the
submission as complete.

Link template:

```text
https://developer.jogos.com/qa?gid={gid}&version=V1.0.0&project=reserveProject&tid={tid}
```

- `gid` = game ID: `gameId` from `get_game(gameId)` / `list_games(...)` / the `create_game` response.
- `tid` = developer account ID: `userId` from `whoami` / `get_user_info`.
- `version` = `V1.0.0` for the MCP first submission (use the version under QA for a later version).
- `project` = `reserveProject` (Reserve Version Game Project) — keep it.
- The link opens the developer portal, so the browser must be signed in to the Jogos developer
  account that owns the game; an already signed-in session with an unexpired cookie opens directly,
  otherwise the portal asks for login first.

Info card template (fill the placeholders; localize the prose for the user's language, keep UI labels
and the URL):

```markdown
> ### Final step — clear online QA before review
>
> The MCP publish flow has done everything it can. The **last gate is manual online QA** in the
> Jogos Developer Portal; MCP cannot pass it for you.
>
> - **Game:** {gameName}
> - **gid** (gameId): `{gid}`
> - **tid** (developer userId): `{tid}`
> - **Version:** `V1.0.0`
> - **Project:** `reserveProject`
>
> **Open online QA:** https://developer.jogos.com/qa?gid={gid}&version=V1.0.0&project=reserveProject&tid={tid}
>
> **Login required:** open the link while signed in to your Jogos developer account (an existing,
> unexpired portal session cookie also works).
>
> 1. Open the link and click **Preview with QATool**.
> 2. **Tools → Options**: set Screen Orientation and the compatible aspect ratios, then click **Save**.
> 3. **Tools → Side columns**: run the game and complete every `*` requirement, then click **Save**.
> 4. Click **Submit** in the QA tool.
> 5. Reply here when done — I will re-check `get_publish_status` and submit the version for review.
>
> Step-by-step guide: docs/online-qa.md (Jogos SDK Agent Kit).
```

The developer's manual (first submission, with screenshots): [`docs/online-qa.md`](online-qa.md) ·
[Chinese](online-qa.zh-CN.md) · agent skill:
[`jogos-online-qa`](../.agents/skills/jogos-online-qa/SKILL.md). Summary of what they do there:

1. Open the link → **Preview with QATool**.
2. **Tools → Options** (required): Screen Orientation, compatible aspect ratios, the automatic
   interstitial checkbox only when the game really uses it → **Save**.
3. **Tools → Side columns** (required): run the game and pass every `*` item (game loads / displays /
   language + SDK init, gameplay start/stop events, ad service requests) → **Save**.
4. **Submit** in the QA tool.
5. Back in MCP: `get_publish_status(gameId)` must show every `qa.checks[].passed: true`, then
   `publish_game`.

Official docs: [QA Quality Check Tutorial](https://docs.jogos.com/guide/qa_introduction.html) ·
[Game Publishing Process](https://docs.jogos.com/guide/game-publishing-process.html).

---

## 5. Status codes

Documented by `get_guidelines`:

| Field | Value | Meaning |
|---|---|---|
| `versionStatus` | `-1` | draft |
| | `0` | pending review |
| | `1` | approved |
| | `2` | rejected (see `refuseMessage`) |
| `gameStatus` | `-1` | not published |
| | `1` | delisted |
| | `2` | published |

Observed in `list_games` but **not documented**: `gameStatus = 3`. Treat unknown values as
"check the developer console" rather than guessing.

`get_publish_status` also returns `versionStatusText` / `gameStatusText`, the `qa` block and a
`pendingReview` boolean (`true` while the version sits in the review flow, observed as `false` on a
draft); `get_game` returns none of these.

### 5.1 Resubmitting a new version of an already submitted game

Iterating on a live or once-submitted game is not the same as the first submission: while a version is
still in review, a second `publish_game` is refused or leaves the state ambiguous. So read
`get_publish_status(gameId)` **before** submitting and branch on `versionStatus`. When updating an
already-published game, keep its existing settings (`save_game_settings`, `isAdService`, ...) unchanged
unless the user explicitly asks; only upload the new build and resubmit. **Exception:** if the new
build adds ad integration while ad service is disabled, ask the user whether to enable ad service
before changing it (see §3.3 and §4).

| `versionStatus` | State | What to do |
|---|---|---|
| `-1` | draft | Free to submit (`publish_game`) once `qa.checks` pass |
| `0` (or `pendingReview: true`) | in review | **Do not submit.** Withdraw first if the pending version is still withdrawable, otherwise wait |
| `1` | approved | Prepare the new build and go through the chain again |
| `2` | rejected | Read `refuseMessage`, fix, then resubmit |

Inside "in review" the platform distinguishes two cases:

- **Withdrawable** — ops have not started reviewing, so the developer may withdraw the pending version
  and submit the new build. **The MCP server exposes no withdraw tool yet, so this branch is pending.**
  Until it lands: ask the user to withdraw in the developer console, poll
  `get_publish_status` until `versionStatus` leaves `0`, and only then run the normal publish chain.
- **Not withdrawable** — ops are already reviewing: do not submit. Wait until `versionStatus` becomes
  `1` or `2`, then continue.

There is no field reporting withdrawability (`canWithdraw` or similar) as of today. Check the console,
and treat "unknown" as "not withdrawable" instead of retrying `publish_game`.

Which interface to read:

| Need | Call |
|---|---|
| Review state + `qa` gate + `pendingReview` | `get_publish_status(gameId)` — the authoritative check before any resubmission |
| Quick version summary while uploading | `get_game(gameId)` — `version`, `versionStatus`, `errorCode`, no `qa` / `pendingReview` |
| Find the game / scan many games | `list_games(page, size, gameName)` — aggregate `versionStatus`, `gameStatus`, `refuseMessage` |

---

## 6. Verified response shapes

`check_game_name` (taken and free names respectively):

```json
{ "gameName": "jjjj", "available": false, "code": "DUPLICATE", "message": "<localized>" }
{ "gameName": "Zebra Sprint Quest 2026", "available": true, "code": "OK", "message": "<localized>" }
```

`list_games` (page 1, size 10):

```json
{
  "page": 1, "size": 10, "total": 21,
  "list": [{
    "gameId": 9859,
    "versionId": null,
    "gameName": "jjjj",
    "version": null,
    "versionStatus": 1,
    "gameStatus": 2,
    "engineType": null,
    "gameFileUrl": null,
    "coverImage": "fd5cdd4739984d4da0c78a41e8ed5837.jpg,07fac5723f7b4b7c86618f0ad7652c6e.jpg",
    "updateTime": 1792462219000,
    "refuseMessage": null
  }]
}
```

`get_game` (same game):

```json
{
  "gameId": 9859,
  "versionId": 121817183,
  "gameName": null,
  "version": "V1.1.0",
  "versionStatus": -1,
  "gameStatus": -1,
  "engineType": null,
  "gameFileUrl": "/opt/jogos/source/games/release/jjjj/7857a8",
  "coverImage": "fd5cdd4739984d4da0c78a41e8ed5837.jpg,07fac5723f7b4b7c86618f0ad7652c6e.jpg",
  "updateTime": 1781677659000,
  "refuseMessage": null
}
```

Things to be careful about when writing client code:

1. `get_game` and `list_games` **disagree** for the same game (`-1/-1` versus `1/2` above).
   `get_game` describes the latest version record, `list_games` the aggregate. Read the field you
   actually need and do not mix them.
2. `get_game.gameFileUrl` returns a **server-side path**, not the URL that was passed in, and
   `gameName` is `null`. Do not parse these paths; only distinguish empty / `uploading` / real path.
3. `updateTime` is epoch milliseconds.

---

## 7. Remaining gaps

1. **No update/delete/version-list tools.** Renaming, re-categorizing, changing the cover of a live
   game, or listing historical versions is console-only.
2. **No withdraw tool.** Withdrawing a pending submission is console-only for now, and no field reports
   whether a version is still withdrawable (§5.1).
3. `engineType` has no documented enum.
4. `gameStatus = 3` is undefined.
5. `get_game` vs `list_games` status disagreement (see §6) is undocumented behaviour.

---

## 8. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Tools not listed yet right after authorizing | The MCP session is still starting | Wait for the connection to settle, then retry |
| `GAME_VERSION_QA_ERROR` on `publish_game` | Self-test gate (manual online QA) not satisfied | Stop; read `qa.checks` / `qa.missing`, output the online QA info card from [`online-qa.md`](online-qa.md) with the direct QA link, and finish those console steps |
| Game update adds ad integration while ad service was disabled | Existing listing configuration has ad service off | Explicitly ask the user whether to enable ad service — ask only, never decide; leaving it off causes review rejection |
| `get_game().gameFileUrl == "uploading"` | Archive still being processed | Poll; do not call `save_version` or `publish_game` yet |
| Upload URL rejected / expired | Tickets are one-time and short-lived | Request a new ticket |
| `401` with a token present | Token expired | Re-authorize or refresh the token |
