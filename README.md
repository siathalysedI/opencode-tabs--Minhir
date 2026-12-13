# opencode-tabs

[![NPM Version](https://img.shields.io/npm/v/opencode-tabs)](https://www.npmjs.com/package/opencode-tabs)
![GitHub License](https://img.shields.io/github/license/Minhir/opencode-tabs)

Session tabs for the OpenCode TUI.

- **Quick navigation** - Switch between sessions with a single click.
- **Session status** - See which sessions are busy or need attention.

<img src="media/demo.gif" width="630" alt="OpenCode tabs demo">

## Install

With OpenCode v2:

```sh
opencode plugin add opencode-tabs
```

`opencode plugin add` installs the plugin and adds it to the global
configuration.

Or, add the package directly to `.opencode/tui.json`:

```json
{
  "$schema": "https://opencode.ai/tui.json",
  "plugin": ["opencode-tabs"]
}
```

The TUI reloads plugin configuration; run `/reload` if the tab bar does not
appear.

## Disable OpenCode's built-in tabs

OpenCode v2 ships its own tab handling. This plugin renders and manages its own
tab strip, so disable the built-in tabs to avoid two competing tab layers:

```json
{
  "tabs": {
    "mode": "off"
  }
}
```

This setting belongs in the CLI settings file (`~/.config/opencode/cli.json` or
`$XDG_CONFIG_HOME/opencode/cli.json`), not in `opencode.json(c)`.

## Multiple terminals

Each TUI instance keeps its own tab list. Two terminals opened on the same
project do not share tabs: opening or closing a tab in one terminal leaves the
other untouched. The instance is identified by the terminal session
(`TERM_SESSION_ID`, `ITERM_SESSION_ID`, `KITTY_WINDOW_ID`, `WEZTERM_PANE`,
`TMUX_PANE`, `DMUX_PANE_ID`), falling back to the process id when none of those is
available.

## Keyboard navigation

The `Next tab`, `Previous tab`, and `Close tab` commands are available in the
command palette. They have no keybindings by default. To open a new tab, use
OpenCode's built-in `New session` command. Check the
[OpenCode keybinds documentation](https://opencode.ai/docs/keybinds/).

To enable keyboard navigation, configure the plugin with options:

```json
{
  "$schema": "https://opencode.ai/tui.json",
  "plugin": [
    [
      "opencode-tabs",
      {
        "keybinds": {
          "next": "<leader>]",
          "previous": "<leader>[",
          "close": "<leader>w"
        }
      }
    ]
  ]
}
```

Restart OpenCode after changing the configuration.

## Show or hide the tab bar

The tab bar is visible by default, including when no tab is open. Set `tabBar`
to `"hide"` to render nothing while keeping the tab commands in the command
palette:

```json
{
  "$schema": "https://opencode.ai/tui.json",
  "plugin": [
    [
      "opencode-tabs",
      {
        "tabBar": "hide"
      }
    ]
  ]
}
```

Combine it with `keybinds` in the same options object if you need both.
