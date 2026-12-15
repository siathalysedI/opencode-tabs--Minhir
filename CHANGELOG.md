# Changelog

## [Unreleased]

- Restore every persisted tab on restart and keep them across TUI restarts: the
  tab list is the user's own, and no automatic path (restore, open, prune) may
  remove a tab. Removed the restore cap (`MAX_RESTORED_TABS`) and `MAX_TABS`
  pruning; only an explicit close removes a tab.
- Resolve the storage key reactively: when the launch project is not yet in the
  data layer at setup, the key is resolved again on the next data change instead
  of giving up once and leaving the strip empty for the whole process.
- Keep one shared tab list per TUI process and restore it once, so switching
  tabs or opening subagent details no longer reopens closed tabs.
- Create the tab controller and keymap once per plugin instead of once per slot
  mount, so remounts no longer restore the store again or register duplicate
  keymap layers.
- Prefer `TMUX_PANE`/`DMUX_PANE_ID` over `TERM_SESSION_ID` for the instance key,
  and fall back to the legacy shared key so existing tmux tabs are migrated, not
  lost.
- Force session sync and cache invalidation when opening or restoring tabs, and
  refresh tracked tabs on session and message update events so a second terminal
  sees new inputs and outputs.
- Resolve child sessions to their root so subagent sessions never open their own
  tab.
- Show the tab bar from the first frame, with a default width, and offer the
  `+` button even when no tab is open.
- Add the `tabBar` option (`"show"` or `"hide"`, default `"show"`) to hide the
  bar while keeping the tab commands registered.
- Keep tabs independent per terminal instance: two TUIs on the same project no
  longer share or close each other's tabs.
- Document OpenCode v2 installation and recommend disabling OpenCode's built-in
  tabs.

## [0.3.0] - 2026-08-26

- Close tabs with a middle-click.

## [0.2.0] - 2026-08-05

- Tab navigation commands and keybinding options.

## [0.1.0] - 2026-08-01

- Initial release.
