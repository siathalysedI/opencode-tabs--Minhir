import type { Context, KeymapCommand } from "@opencode/plugin/tui";
import { PROJECT_NAME } from "../consts.js";

type SessionTabsActions = {
  next: () => boolean;
  previous: () => boolean;
  closeActive: () => boolean;
};

type CommandDefinition = {
  action: keyof SessionTabsActions;
  name: string;
  title: string;
  desc: string;
};

const commandDefinitions: CommandDefinition[] = [
  {
    action: "next",
    name: `${PROJECT_NAME}.next`,
    title: "Next tab",
    desc: "Switch to the next tab",
  },
  {
    action: "previous",
    name: `${PROJECT_NAME}.previous`,
    title: "Previous tab",
    desc: "Switch to the previous tab",
  },
  {
    action: "closeActive",
    name: `${PROJECT_NAME}.close`,
    title: "Close tab",
    desc: "Close the active tab",
  },
];

// v2 keymap layers own their lifetime: the host removes the layer when the
// component that created it is disposed, so no manual unregister is needed.
export function createSessionTabsKeymap(
  api: Context,
  actions: SessionTabsActions,
) {
  const commands: KeymapCommand[] = commandDefinitions.map((command) => ({
    id: command.name,
    title: command.title,
    description: command.desc,
    group: "Tabs",
    palette: true,
    run: actions[command.action],
  }));

  api.keymap.layer(() => ({
    commands,
    bindings: commandDefinitions.map((command) => command.name),
  }));
}
