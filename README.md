# Rubbish

A recycle bin for **DeepSeek Harness (DSH)** conversations. Delete a conversation and it goes to **Rubbish** instead of being erased immediately. It stays recoverable for **15 days**, then is permanently removed automatically. You can also restore it or delete it permanently from the Rubbish page.

> Tested with DSH `0.4.0-rc.2` on Windows. UI text is currently Chinese; other platforms are expected to work but are untested.

[中文说明](README.zh-CN.md)

## Features

- **Delete → Rubbish** in every session context menu, with a trash-can icon.
- **Rubbish page** in the sidebar with a live count badge.
- Each row shows the conversation title, deletion time, remaining days and expiry time.
- **Restore** puts the conversation back in the sidebar. Both restore and permanent delete ask for confirmation first; restore is green, delete is red.
- **Batch actions:** click **批量选择** (Batch select) to show checkboxes with **全选** / **取消全选** (select all / clear), **还原所选** (restore selected) and **彻底删除所选** (delete selected permanently). Both actions show a confirmation with the count and titles. One failed item does not stop the rest; the result reports how many succeeded, are still held by DSH, or failed.
- **Automatic purge after 15 days**: the host runs a catch-up sweep 2 seconds after startup and then checks hourly. If DSH was closed at the deadline, cleanup happens at the next start.
- **Fully local**: no network requests, no telemetry, no runtime dependencies.

## How it works

Moving a conversation to Rubbish is a **soft delete**:

1. Stop any running work in the conversation.
2. Archive it, so DSH hides it from the normal session list.
3. Write a small ledger entry.

The conversation log stays in DSH's session storage while it is in Rubbish. Permanent deletion calls DSH's own `workspaceRegistry.deleteSession()`, so the same cleanup rules apply as DSH's built-in deletion (subagent and side conversations go with the root; ordinary forks are independent copies and stay).

- Ledger: `$DSH_HOME/storages/rubbish/trash.json` (default `~/.dsh/storages/rubbish/trash.json`).
- Purging also removes the conversation's projection cache file under `$DSH_HOME/storages/session_projcache/sessions/`.
- Retention starts when you click Delete. Restoring and deleting again starts a fresh 15-day period.

### Known limitations

- **Held conversations:** a conversation currently held by this DSH process cannot be physically removed in-process. It is marked as pending and removed on the next DSH start.
- **JSONL persistence only:** DSH's SQLite session backend does not support deleting individual sessions; the plugin refuses with an unsupported error instead of touching the database.
- **Shared archived state:** trashed conversations also appear in DSH's built-in **Archived** view. Unarchiving one there is treated as a restore and removes it from the Rubbish ledger.
- **Cleanup only runs while the plugin is enabled.** If you disable or uninstall it, existing Rubbish entries stay archived and are not purged automatically.
- **Not a forensic erase:** attachments (`attachments/`), forks, exports, logs, backups and other plugins' data (for example cost ledgers) are untouched. Deleting permanently cannot be undone.
- **UI language:** strings are Chinese-only for now.

## Install

Requirements: DSH desktop or web profile (`0.4.0-rc.2` tested) with the default JSONL session persistence.

### From npm (recommended)

Install from npm either:

- Open **Plugins** in DSH, use the install/add-bundle action and enter `dsh-rubbish`; or
- Install from a terminal, add it to the profile bundles, then restart DSH or reopen the window:

```powershell
dsh plugin --profile desktop add dsh-rubbish
# then add "dsh-rubbish" to dsh.profile.bundles in ~/.dsh/profiles/desktop/package.json
```

### From GitHub

Use the Plugins page's install action with the Git address, for example `github:AlsylR/dsh-rubbish`, or install it from a clone:

```powershell
git clone https://github.com/AlsylR/dsh-rubbish.git
dsh plugin --profile desktop add ./dsh-rubbish
# then add "dsh-rubbish" to dsh.profile.bundles in ~/.dsh/profiles/desktop/package.json
```

Restart DSH or reopen the window after installing so the client bundle is loaded. The built client bundle (`lib/client.js`) is committed, so users do not need a build step.

## Usage

1. Right-click a conversation in the sidebar and choose **删除** (Delete).
2. The conversation disappears from the normal list and appears under **Rubbish** in the sidebar.
3. Open Rubbish to **还原** (restore) or **彻底删除** (delete permanently); each asks for confirmation. For several conversations at once, click **批量选择**, tick the rows (or **全选**), then use **还原所选** or **彻底删除所选**.

The current conversation can be moved to Rubbish as well; the main view clears afterwards.

## Development

The plugin is plain JavaScript with no dependencies:

- `lib/index.js` — host side: HTTP routes, ledger, archive/restore/purge, timers and reconciliation.
- `src/client.js` — client source (no JSX). `scripts/build-client.mjs` wraps it into `lib/client.js`.
- `cordis.patch.yml` — inserts the host row into the DSH profile.

```powershell
node scripts/build-client.mjs
node --check lib/index.js
node --check lib/client.js
```

`lib/client.js` is generated and must be rebuilt and committed after changing `src/client.js`. After changing plugin files in an installed copy, restart DSH or reopen the window to load the updated client bundle.

Host HTTP routes (owner-only; POST bodies are limited to 4 KB):

- `GET /dsh-rubbish/state`
- `POST /dsh-rubbish/trash` with `{ "sessionId": "...", "title": "..." }`
- `POST /dsh-rubbish/restore` with `{ "sessionId": "..." }`
- `POST /dsh-rubbish/purge` with `{ "sessionId": "..." }` → `{ "mode": "immediate" | "pending" | "gone" }`

## Credits and license

MIT. See [LICENSE](LICENSE).

The owner-check and bounded-JSON route pattern is adapted from the `session-delete` route in [`dsh-claude-style`](https://github.com/Nwflower/dsh-claude-style) (MIT, Nwflower); this implementation is rewritten for Rubbish.
