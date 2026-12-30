---
name: jogos-online-qa
description: Hand off and walk the developer through the manual online QA (self-test) gate in the Jogos Developer Portal after the MCP publishing flow - output the hand-off info card with the direct QA link, then cover Options, Side columns and Submit. Use when publish_game fails with GAME_VERSION_QA_ERROR, get_publish_status().qa has missing checks (SAVE_OPTION / SAVE_SDK / SAVE_OPTION_DEMO / SAVE_SDK_DEMO), a version is blocked before review, an update adds ad integration while ad service is disabled, or the user asks about QA & Controls, Preview with QATool or online QA detection. In-game SDK integration is covered by jogos-sdk-core; the MCP publish chain by jogos-publish.
---

# Online QA (manual last gate) after MCP publishing

This skill covers the **manual online QA** that the Jogos MCP server cannot perform. The MCP flow
(`create_game` → `save_game_settings` → `upload_game_package` → `get_publish_status` → `publish_game`)
stops at the QA gate: `publish_game` answers `GAME_VERSION_QA_ERROR` until the version's QA result is
saved from the console QA tool (**Preview with QATool**).

Full walkthrough with screenshots: [`docs/online-qa.md`](../../../docs/online-qa.md).

## 1. When this skill applies

Stop the publish chain and run this hand-off as soon as:

- `get_publish_status(gameId).qa.checks` has any item with `passed: false` (see `qa.missing`), or
- `publish_game` returns `GAME_VERSION_QA_ERROR`.

Do **not** call `publish_game` again, and do **not** tell the developer the submission is complete.
Output the hand-off info card below instead.

## 2. Resolve the two IDs through MCP (never guess)

| Placeholder | Meaning | Where to read it |
|---|---|---|
| `{gid}` | game ID | `gameId` from `get_game(gameId)` / `list_games(...)` / `create_game` |
| `{tid}` | developer account ID | `userId` from `whoami` / `get_user_info` |
| version | QA version | `V1.0.0` for the MCP first submission (`get_game(gameId).version` / `get_publish_status(gameId)`) |

## 3. Hand-off info card (output this after the last MCP step)

Fill the placeholders and send it as a formatted card. If the user writes another language, localize
the prose but keep the field keys, console UI labels and the URL unchanged.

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

## 4. QA link

```text
https://developer.jogos.com/qa?gid={gid}&version=V1.0.0&project=reserveProject&tid={tid}
```

Fixed query parameters: `version=V1.0.0` (first submission; use the version under QA for a later
version), `project=reserveProject` (Reserve Version Game Project). Never invent `gid` / `tid`.

**Sign-in required:** the link opens the developer portal QA page, so the browser must be signed in
to the Jogos developer account that owns the game (an already signed-in session with an unexpired
cookie works directly; otherwise the portal asks for login first).

## 5. What the developer does (summary)

1. Open the QA & Controls page and click **Preview with QATool**.
2. **Tools → Options** (required): Screen Orientation, compatible aspect ratios (Auto / 16:9 /
   21:9 / 4:3), the "automatically play interstitial ads" checkbox only if the game really uses it
   → **Save**.
3. **Tools → Side columns** (required): run the game and pass every `*` item — game loads / displays
   / language, SDK initialized, gameplay start/stop events, ad service requests (rewarded / midgame
   / banner) → **Save**.
4. Click **Submit** in the bottom bar.
5. Wait for the developer's reply, then call `get_publish_status(gameId)` and continue `jogos-publish`.

## 6. After the developer submits QA

```text
get_publish_status(gameId) → every qa.checks[].passed must be true and qa.missing empty
publish_game(gameId, versionInfo) → version enters review (versionStatus = 0)
```

If `GAME_VERSION_QA_ERROR` persists, read `qa.checks` / `qa.missing` and send back only the missing
items (with the same link); do not retry blindly.

**Update check — newly added ad integration:** if this is an update of an already-published game and
the QA / Side columns detection (or your inspection of the build) shows the updated build requests
ads while the game's existing listing configuration has ad service disabled, explicitly ask the user
whether to enable ad service — ask only, never decide on your own; leaving it disabled causes review
rejection.

## Hard rules

- **Always output the hand-off info card + link when the QA gate is reached** — never end the flow
  silently, and never claim the review submission succeeded before manual QA.
- **`gid` = game `gameId`; `tid` = `userId` from `whoami` / `get_user_info`.** Never guess or reuse
  another account's ID.
- **The QA gate is manual and per version.** Every version needs its own QA result; MCP cannot save
  it.
- **Do not retry `publish_game` on `GAME_VERSION_QA_ERROR`** — send the online QA card instead.
- **Keep `project=reserveProject` and `version=` consistent with the version being submitted.**
- **Update with newly added ad integration — ask, never decide.** On an update of an already-published
  game, if the self-test / QA detection or the agent finds the build adds ad integration while the
  existing listing has ad service disabled, explicitly ask the user whether to enable ad service; do
  not enable or change `isAdService` on your own. Leaving it off causes review rejection.
