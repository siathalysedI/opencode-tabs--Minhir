import type { Context } from "@opencode/plugin/tui";
import { createRoot } from "solid-js";
import { describe, expect, it, vi } from "vitest";

import { createSessionTabsKeymap } from "./sessionTabsKeymap.js";

vi.mock("solid-js", async () => {
  // @ts-expect-error Solid does not publish declarations for this runtime entry.
  return import("solid-js/dist/solid.js");
});

const commandIDs = {
  next: "opencode-tabs.next",
  previous: "opencode-tabs.previous",
  close: "opencode-tabs.close",
} as const;

describe("session tabs keymap", () => {
  it("registers palette commands with configurable bindings", () => {
    const layer = vi.fn();
    const api = { keymap: { layer } } as unknown as Context;
    const actions = {
      next: vi.fn(() => true),
      previous: vi.fn(() => false),
      closeActive: vi.fn(() => true),
    };

    const dispose = createRoot((dispose) => {
      createSessionTabsKeymap(api, actions);
      return dispose;
    });

    expect(layer).toHaveBeenCalledOnce();

    const factory = layer.mock.calls[0]?.[0] as () => {
      commands: Array<{
        id: string;
        title: string;
        description: string;
        group: string;
        palette: boolean;
        run: () => unknown;
      }>;
      bindings: string[];
    };
    const { commands, bindings } = factory();

    expect(
      commands.map(({ id, title, description, group, palette }) => ({
        id,
        title,
        description,
        group,
        palette,
      })),
    ).toEqual([
      {
        id: commandIDs.next,
        title: "Next tab",
        description: "Switch to the next tab",
        group: "Tabs",
        palette: true,
      },
      {
        id: commandIDs.previous,
        title: "Previous tab",
        description: "Switch to the previous tab",
        group: "Tabs",
        palette: true,
      },
      {
        id: commandIDs.close,
        title: "Close tab",
        description: "Close the active tab",
        group: "Tabs",
        palette: true,
      },
    ]);
    expect(bindings).toEqual([
      commandIDs.next,
      commandIDs.previous,
      commandIDs.close,
    ]);

    expect(commands[0]?.run()).toBe(true);
    expect(commands[1]?.run()).toBe(false);
    expect(commands[2]?.run()).toBe(true);
    expect(actions.next).toHaveBeenCalledOnce();
    expect(actions.previous).toHaveBeenCalledOnce();
    expect(actions.closeActive).toHaveBeenCalledOnce();

    dispose();
  });
});
