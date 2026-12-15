# Changelog

## [Unreleased]

- Keep one shared tab list per TUI process and restore only the `MAX_RESTORED_TABS`
  (three) most recently active tabs, so switching tabs or opening subagent
  details no longer reopens every session kept from earlier runs.
- Create the tab controller and keymap once per plugin instead of once per slot
  mount, so remounts no longer restore the store again or register duplicate
  keymap layers.
- Prefer `TMUX_PANE`/`DMUX_PANE_ID` over `TERM_SESSION_ID` for the instance key,
  and read the legacy shared key once so existing tmux tabs are not lost.
- Force session sync and cache invalidation when opening or restoring tabs, and
  refresh tracked tabs on session and message update events so a second terminal
  sees new inputs and outputs.
- Cap the tab strip to the `MAX_TABS` most recently active tabs while keeping the
  active tab, and resolve child sessions to their root so subagent sessions never
  open their own tab.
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
