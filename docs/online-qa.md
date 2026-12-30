[**English**](online-qa.md) | [简体中文](online-qa.zh-CN.md)

# Online QA (first submission): manual walkthrough

The MCP publishing flow covers the draft, settings, assets and build upload. The **last gate is
online QA**, and it is **manual**: the Jogos MCP server cannot perform it. `publish_game` refuses to
submit until the QA result is saved for the version (`GAME_VERSION_QA_ERROR`).

This guide is the step-by-step manual for a **first submission** (version `V1.0.0`), and defines the
**hand-off info card** the agent must output with the direct QA link once the last MCP step is done.

Official references: [QA Quality Check Tutorial](https://docs.jogos.com/guide/qa_introduction.html) ·
[Game Publishing Process](https://docs.jogos.com/guide/game-publishing-process.html) ·
MCP self-test gate: [publish-mcp.md](publish-mcp.md) §4 ·
Agent skill: [`jogos-online-qa`](../.agents/skills/jogos-online-qa/SKILL.md).

---

## 1. Agent hand-off: when and what to output

Trigger — as soon as the MCP flow reaches the QA gate:

- `get_publish_status(gameId).qa.checks` has any item with `passed: false` (see `qa.missing`), or
- `publish_game` answers `GAME_VERSION_QA_ERROR`.

At that point the agent **must stop and output the hand-off info card + direct QA link** below. Do not
call `publish_game` again, and do not tell the developer the submission is complete until the QA
result is saved and `qa.checks` all pass.

Before writing the card, resolve the values through MCP (never guess):

| Placeholder | Value | MCP source |
|---|---|---|
| `{gid}` | game ID (`gameId`) | `get_game(gameId)` / `list_games(...)` / the `create_game` response |
| `{tid}` | developer account ID (`userId`) | `whoami` / `get_user_info` |
| version | `V1.0.0` for the MCP first submission | `get_game(gameId).version` / `get_publish_status(gameId)` |
| project | `reserveProject` (Reserve Version Game Project) | fixed for this console page |

### Hand-off info card (copy and fill in)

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

Card rules:

- Keep the URL on one line as a clickable link, with `gid` / `tid` already filled in.
- Mention that the link requires a signed-in Jogos developer account (unless the browser already has
  a valid portal session cookie).
- If the user writes another language, localize the card prose but keep the field keys, console UI
  labels (`Preview with QATool`, `Options`, `Side columns`, `Save`, `Submit`) and the URL unchanged.
- Never ask for or include the developer's password / token in the card.
- A later version reuses the same card with that version in the `version=` parameter.

---

## 2. QA console URL

```text
https://developer.jogos.com/qa?gid={gid}&version=V1.0.0&project=reserveProject&tid={tid}
```

| Query parameter | Value | Notes |
|---|---|---|
| `gid` | game ID | `gameId` from MCP game tools |
| `version` | `V1.0.0` | Version being submitted; first submission over MCP uses `V1.0.0`. Use the real version for later versions |
| `project` | `reserveProject` | Opens the **Reserve Version Game Project**; keep this parameter |
| `tid` | developer account ID | `userId` from `whoami` / `get_user_info` |

The same page is available in the developer console under **Editing Suite → QA & Controls**; the
console's own URL looks like `developer.jogos.com/manage/game-detail/qa?gid=...&tid=...`.

**Sign-in required:** the QA page belongs to the developer portal, so the browser must be signed in
to the Jogos developer account that owns the game. If that browser already has an unexpired portal
session cookie, the link opens the page directly; otherwise the portal asks you to sign in first.

---

## 3. Step-by-step (first submission)

### Step 1 — Open the QA & Controls page

Open the link from §2. You land on the game's **QA & Controls** page:

![QA & Controls page](images/online-qa/qa-controls.png)

- **Reserve Version Game Project** — the project being submitted.
- **Version** — `V1.0.0` on the first submission.
- **Version State**, **Game Type** (for example `HTML5`), **Compression Format** (for example `Zip`) —
  current version information.
- **Self QA Test** — the checks tracked for this version (`SAVE_SDK`, `SAVE_OPTION`, and the demo pair
  for buy-out games). They turn green once the matching QA result is saved for the version.
- **Preview with QATool** — opens the online QA tool. Click it.

### Step 2 — Enter the QA tool

**Preview with QATool** opens the QA tool:

![QA tool — Options tab](images/online-qa/qa-tool-options.png)

- **Left**: game simulation viewport (the top bar switches PC / mobile simulation; the bottom-left
  area shows the SDK runtime logs).
- **Bottom bar**: **Submit**, **Real machine Run** (shows a QR code for testing on a phone),
  **Quit QA Tool**, **RePlay**.
- **Right**: **Tools** tabs — **Options** (required), **Side columns** (required), plus optional tools
  such as Simulate User and Controller — and the **Inspector** panel for the selected tab.

### Step 3 — Tools → Options (required; must be saved)

The **Options** tab is mandatory: *"The current tab is a required field. Configuring and synchronizing
the game version submission is crucial for the running experience."*

1. **Game Options**
   - **Screen Orientation** — pick what the game really supports: `LANDSCAPE`, `PORTRAIT`, or `BOTH`
     (desktop defaults to landscape). The example above shows `LANDSCAPE`.
   - **Compatible with mainstream screen aspect ratios** — `Auto` (default), `16:9`, `21:9`, `4:3`.
     Guidance from the official docs: `16:9` is the recommended default; `21:9` only for games
     designed for it (otherwise black bars on both sides); `4:3` for old PC / retro titles; `Auto` when
     the UI adapts from `4:3` to `21:9`.
   - **This game hopes to automatically play interstitial ads** — check it only when the game really
     wants automatic interstitial ads; otherwise leave it unchecked. It must match how the game was
     actually built and the `isAdService` setting.
2. Click **Save**.

The Options panel must have a saved result before the version can be submitted.

### Step 4 — Tools → Side columns (required detection items; must be saved)

Switch to **Tools → Side columns**:

![QA tool — Side columns tab](images/online-qa/qa-tool-side-columns.png)

Read the notice: *"The current tab dynamically detects and enables services. Items marked with `*`
must pass the detection, otherwise, version submission for review will not be possible!"*

1. Start the game in the viewport (**RePlay** / **Play Now**) and play through the basic flow.
2. **Requirements** — confirm:
   - `* The game loads correctly`
   - `The game displays correctly` → `Yes` / `No` (the platform cannot always judge visual
     correctness; pick `Yes` when the game really renders correctly)
   - `The game language initializes correctly` → `Yes` / `No`
3. **Requirements (SDK)** — trigger each interface inside the game; for example, if the game uses ads,
   click the ad entry in-game so the platform detects the call:
   - `* SDK has been initialized`
   - `* A gameplay start event has been triggered`
   - `* A gameplay stop event has been triggered`
   - `* Ad services has been requested`
   - `* A rewarded ad has been requested`
   - `* A midgame ad has been requested`
   - `* A banner has been requested`

   The list is generated from the services the version enables — read the items shown on the page;
   **every `*` item must pass**. Do not tick items the game does not actually implement: the tab
   detects real calls, and the SDK lifecycle (`init` → gameplay start/stop events) is required even
   when the game serves no ads.
4. Click **Save**.

> Ads may not fill in the QA preview environment (this is expected — see
> [pitfalls.md](pitfalls.md) §27). Trigger the SDK request from the game as usual so the matching
> detection item passes.

> **Update exception — newly added ad integration:** if this is an update of an already-published
> game and the QA / Side columns detection (or your inspection of the build) shows the updated build
> requests ads while the game's existing listing configuration has ad service disabled, stop and
> explicitly ask the user whether to enable ad service — ask only, never decide on your own. Leaving
> ad service disabled when the build uses ads causes review rejection.

### Step 5 — Submit the QA result

Click **Submit** in the QA tool's bottom bar. This saves the QA result for the version; the
**Self QA Test** entries on the QA & Controls page turn green when it is recorded.

Optional buttons: **Real machine Run** shows a QR code to test on a real device; **Quit QA Tool**
leaves the tool; **RePlay** restarts the game preview.

### Step 6 — Back to MCP: verify and submit for review

1. Call `get_publish_status(gameId)` → every `qa.checks[].passed` must be `true` (and `qa.missing`
   empty).
2. Call `publish_game(gameId, versionInfo)` → the version enters review (`versionStatus = 0`).
3. If `publish_game` still returns `GAME_VERSION_QA_ERROR`: read `qa.checks` / `qa.missing`, return to
   the matching tab (**Options** or **Side columns**), **Save** again, **Submit** again, then re-check.
   Do not retry `publish_game` blindly.

---

## 4. MCP QA codes → console action

| Code | Required for | Console action |
|---|---|---|
| `SAVE_OPTION` | always | Options tab completed and **Save**d |
| `SAVE_SDK` | retail games with ads enabled | Side columns SDK detection items passed, **Save**d and **Submit**ted |
| `SAVE_OPTION_DEMO` | buy-out (`gameMonentization = 2`) | Demo settings saved |
| `SAVE_SDK_DEMO` | buy-out | Demo SDK self-test data saved |

Read `code` and `passed` only; the server's text fields are localized.

---

## 5. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| The link does not open the right game | Wrong `gid` / `tid` | Re-read `gid` = `gameId` (MCP game tools) and `tid` = `userId` (`whoami` / `get_user_info`); never guess |
| The page shows the wrong version | `version=` does not match the version under submission | Use `get_game(gameId).version` (`V1.0.0` on the first MCP submission); every version has its own QA result |
| `publish_game` → `GAME_VERSION_QA_ERROR` | A required QA item is not saved yet | Read `qa.checks` / `qa.missing`, redo that item, **Save**, **Submit** |
| A `*` item in Side columns stays unchecked | The game never called that interface during the run | Trigger the interface in-game (for example click the ad button) and watch the SDK log at bottom-left; check the SDK integration |
| Submission still blocked after QA | Options not saved, or the QA result was not submitted | Re-open **Options** → **Save**; **Side columns** → **Save**; then **Submit** |
| Update build requests ads but ad service is disabled | Existing listing configuration has ad service off | Stop and ask the user whether to enable ad service — ask only, never decide; leaving it off causes review rejection |

---

## 6. Notes

- Online QA is **manual and per version**: MCP cannot perform it, and the QA result is attached to the
  version being submitted. Every new version repeats this step.
- Keep the Options choices (`isAdService`, screen orientation, aspect ratios, interstitial ads)
  consistent with how the game was actually built.
- **Updates with newly added ad integration:** if an updated build requests ads while the existing
  listing configuration has ad service disabled, the agent must explicitly ask the user whether to
  enable ad service — ask only, never decide on its own (see §3 Step 4).
- After manual QA passes, the agent finishes with `publish_game`; review is asynchronous.
- Screenshots in this guide are from the Jogos Developer Portal and show the English console UI.
